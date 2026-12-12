import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { assertSignedBundle, parseSignedCatalog } from '@agy-max/core-src/packages/core/plugin-trust.mjs';
import { decodeModuleBundle } from '@agy-max/core-src/packages/core/module-bundle.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUILD_SCRIPT = fileURLToPath(new URL('../scripts/build.mjs', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

test('build signs bundles and the catalog with a throwaway key the core trusts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-plugins-build-'));
  try {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
      publicKeyEncoding: { format: 'der', type: 'spki' }
    });
    const keyPath = join(dir, 'signing-key.pem');
    writeFileSync(keyPath, privateKey, { mode: 0o600 });
    const keyId = sha256(publicKey).slice(0, 16);
    const keys = { [keyId]: publicKey.toString('base64') };

    const outDir = join(dir, 'dist');
    const tag = 'plugins-test';
    const result = spawnSync(process.execPath, [BUILD_SCRIPT, outDir, '--tag', tag], {
      cwd: REPO_ROOT,
      env: { ...process.env, AGY_PLUGINS_SIGNING_KEY: keyPath },
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);

    const catalogBytes = readFileSync(join(outDir, 'catalog.json'));
    const catalog = parseSignedCatalog(catalogBytes, readFileSync(join(outDir, 'catalog.json.sig'), 'utf8'), keys);
    assert.equal(catalog.tag, tag);
    assert.equal(catalog.plugins.length, readdirSync(join(REPO_ROOT, 'plugins')).length);
    assert.equal(catalogBytes.includes(Buffer.from(tag)), true);

    for (const entry of catalog.plugins) {
      const bytes = readFileSync(join(outDir, entry.asset));
      assert.equal(sha256(bytes), entry.sha256, `${entry.asset} sha256`);
      assert.equal(bytes.length, entry.bytes, `${entry.asset} size`);
      assert.equal(bytes[9], 255, `${entry.asset} gzip OS byte`);
      const bundle = assertSignedBundle(decodeModuleBundle(bytes, { expectedId: entry.id, expectedVersion: entry.version }), keys);
      assert.deepEqual([...bundle.files].map(f => f.path), [...bundle.files].map(f => f.path).sort((a, b) => a.localeCompare(b, 'en')));
      assert.equal(bundle.files.some(f => f.path.endsWith('.test.mjs') || f.path.startsWith('tests/')), false);
    }
    assert.equal(catalog.plugins.filter(p => p.recommended).map(p => p.id).sort().join(','), 'chat-flow,i18n,memory-guard,telemetry,workspace-nav');

    const collectionName = `agy-max-plugins-offline-${tag}.collection.gz`;
    const collectionBytes = readFileSync(join(outDir, collectionName));
    assert.equal(collectionBytes[9], 255);
    const collection = JSON.parse(gunzipSync(collectionBytes).toString('utf8'));
    assert.equal(collection.format, 1);
    assert.equal(collection.kind, 'agy-max-plugin-collection');
    assert.equal(collection.catalog, catalogBytes.toString('utf8'));
    assert.deepEqual(collection.signature, JSON.parse(readFileSync(join(outDir, 'catalog.json.sig'), 'utf8')));
    for (const entry of catalog.plugins) {
      assert.deepEqual(Buffer.from(collection.bundles[entry.asset], 'base64'), readFileSync(join(outDir, entry.asset)));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
