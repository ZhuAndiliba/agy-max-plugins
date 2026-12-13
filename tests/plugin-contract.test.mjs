import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ALL_MODULE_IDS, MODULE_BY_ID } from '@agy-max/core-src/packages/core/catalog.mjs';
import { PUBLIC_CORE_MODULES } from '@agy-max/core-src/packages/core/plugin-resolver.mjs';
import { DEFAULT_SETTINGS } from '@agy-max/core-src/lib/settings.mjs';

const PLUGINS_DIR = fileURLToPath(new URL('../plugins/', import.meta.url));
const PUBLIC = new Set(PUBLIC_CORE_MODULES);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) {
      if (name === 'tests') continue;
      walk(path, out);
    } else if (/\.(?:mjs|js)$/.test(name) && !name.endsWith('.test.mjs')) {
      out.push(path);
    }
  }
  return out;
}

// Only the leading ESM import block and `import(\`@agy-max/core/...\`)` templates count: client scripts are
// minified bundles whose string contents can contain anything that looks like an import.
function importSpecifiers(source) {
  const specs = [];
  const lines = source.split('\n');
  let inImport = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!inImport && /^(?:import|export)\b/.test(trimmed)) inImport = true;
    else if (!inImport) {
      if (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('/*') && !trimmed.startsWith('*')) break;
      continue;
    }
    for (const match of line.matchAll(/\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3/g)) specs.push(match[2] || match[4]);
    if (/;\s*$/.test(line)) inImport = false;
  }
  for (const match of source.matchAll(/import\s*\(\s*`([^`]+)`\s*\)/g)) specs.push(match[1]);
  return specs;
}

test('each plugin module.json matches the core catalog and its settings keys', async () => {
  assert.deepEqual([...readdirSync(PLUGINS_DIR)].sort(), [...ALL_MODULE_IDS].sort());
  for (const id of ALL_MODULE_IDS) {
    const dir = join(PLUGINS_DIR, id);
    const manifest = JSON.parse(readFileSync(join(dir, 'module.json'), 'utf8'));
    const meta = MODULE_BY_ID.get(id);
    assert.equal(manifest.id, id);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    // telemetry and mobile-link use the module-bus slots, services and host hooks added in core API 3.
    assert.equal(manifest.coreApi, id === 'telemetry' || id === 'mobile-link' ? 3 : 2);
    assert.equal(typeof manifest.displayName?.['zh-CN'], 'string');
    assert.equal(typeof manifest.description?.['en'], 'string');
    const settings = await import(pathToFileURL(join(dir, manifest.settingsSchema || './settings.mjs')).href);
    const keys = Object.entries(settings).find(([name, value]) => name.endsWith('_KEYS') && Array.isArray(value))?.[1];
    assert.ok(keys, `${id} settings.mjs must export a *_KEYS array`);
    if (settings.PLUGIN_SETTINGS) {
      // A plugin that defines its own settings keeps them out of the core and lists them in module.json for purge.
      const own = Object.keys(settings.PLUGIN_SETTINGS.defaults);
      assert.deepEqual(meta.settingsKeys, [], `${id} settings belong to the plugin, not the core catalog`);
      assert.deepEqual([...own].sort(), [...keys].sort());
      assert.deepEqual([...manifest.settingsKeys].sort(), [...keys].sort(), `${id} module.json settingsKeys`);
      for (const key of own) assert.equal(Object.hasOwn(DEFAULT_SETTINGS, key), false, `${id}.${key} collides with a core setting`);
      for (const [key, value] of Object.entries(settings.PLUGIN_SETTINGS.defaults)) {
        assert.equal(settings.PLUGIN_SETTINGS.validate(key, value), true, `${id}.${key} default passes its own validation`);
      }
    } else {
      assert.deepEqual([...keys].sort(), [...meta.settingsKeys].sort(), `${id} settings keys drifted from catalog`);
    }
  }
});

test('runtime plugin files import only @agy-max/core public files and their own relative files', () => {
  for (const id of ALL_MODULE_IDS) {
    const pluginDir = join(PLUGINS_DIR, id);
    for (const file of walk(pluginDir)) {
      const source = readFileSync(file, 'utf8');
      for (const spec of importSpecifiers(source)) {
        const where = `${relative(PLUGINS_DIR, file)} imports ${spec}`;
        if (spec.startsWith('@agy-max/core-src/')) assert.fail(`${where}: tests-only core-src prefix in runtime code`);
        if (spec.startsWith('@agy-max/core/')) {
          const name = spec.slice('@agy-max/core/'.length);
          // Services build `import(\`@agy-max/core/${name}\`)`; the names come from their destructuring lists.
          if (name.includes('${')) continue;
          assert.ok(PUBLIC.has(name), `${where}: not a public core module`);
          continue;
        }
        if (spec.startsWith('.')) {
          const target = resolve(pluginDir, spec);
          const rel = relative(pluginDir, target);
          assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel), `${where}: resolves outside the plugin`);
          continue;
        }
        assert.ok(spec.startsWith('node:'), `${where}: unexpected bare import`);
      }
    }
  }
});

test('every plugin file is tracked by git, so a clean checkout builds the same packages', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const ignored = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--', 'plugins'], { cwd: root, encoding: 'utf8' });
  assert.equal(ignored.status, 0, ignored.stderr);
  assert.deepEqual(ignored.stdout.split('\n').filter(Boolean), []);
  // The managed agy-fast must ship the programs its MCP config starts.
  const vendor = join(root, 'plugins', 'agy-fast', 'vendor', 'agy-fast');
  const mcp = readFileSync(join(vendor, 'mcp_config.json'), 'utf8');
  const referenced = [...mcp.matchAll(/\$\{PLUGIN_ROOT\}\/([^"\s]+)/g)].map(m => m[1]);
  assert.ok(referenced.length > 0);
  for (const rel of referenced) assert.ok(existsSync(join(vendor, rel)), `agy-fast is missing ${rel}`);
});
