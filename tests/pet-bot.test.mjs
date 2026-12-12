import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHookBus } from '@agy-max/core-src/packages/core/hook-bus.mjs';
import { createSettingsStore, registerPluginSettings } from '@agy-max/core-src/lib/settings.mjs';
import { PLUGIN_SETTINGS } from '../plugins/pet-bot/settings.mjs';
import { CORE_DIR } from '../scripts/core-path.mjs';
import { createBridgeServer } from '../plugins/pet-bot/bridge-server.mjs';
import { registerModule, uninstallModule } from '../plugins/pet-bot/service.mjs';

// Real bridge and workspace code, but no system notifications, app activation or desktop shell launches.
async function quietDeps() {
  return {
    workspaceInit: await import('../plugins/pet-bot/workspace-init.mjs'),
    pacerMod: await import('../plugins/pet-bot/pacer.mjs'),
    petSettings: await import('../plugins/pet-bot/settings.mjs'),
    createBridgeServer,
    sendSystemNotification: async () => ({ ok: true }),
    activateAntigravityApp: async () => ({ ok: true }),
    openLocalFile: null,
    launchDesktopShell: async () => ({ ok: false, launched: false })
  };
}

test('the desktop pet serves its bridge from its own data dir, releases it on unload, and uninstall removes only its wiring', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-pet-'));
  const dataDir = join(dir, 'data');
  const settings = createSettingsStore(dataDir);
  const bus = createHookBus();
  const scope = bus.scope('pet-bot');
  // What the host does before registerModule: the pet's own settings exist while it is loaded.
  scope.onUnload('pet-bot', registerPluginSettings(PLUGIN_SETTINGS));
  assert.throws(() => settings.set({ petScale: 3 }), /设置选项无效/);
  assert.equal(settings.set({ petBotEnabled: true, petScale: 1.234 }).petScale, 1.23);
  try {
    await registerModule(scope, {
      home: dir, dataDir, pluginRoot: CORE_DIR, settings, moduleId: 'pet-bot', autoLaunchShell: false,
      hubWindows: { list: () => [], evalIn: async () => null, cdpSend: async () => null, pollNow() {} },
      conversationService: { available: () => false, call: async () => { throw new Error('offline'); } },
      petBotDeps: await quietDeps()
    });
    const status = (await bus.dispatchRpc('petBot.status', { method: 'petBot.status' })).reply;
    assert.equal(status.running, true);
    assert.ok(status.port > 0);
    assert.match(status.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const ws = status.workspaceDir;
    assert.ok(ws.startsWith(dataDir), 'default workspace lives in the plugin data dir');
    assert.match(readFileSync(join(ws, '.agents', 'hooks.json'), 'utf8'), /hook-runner\.mjs/);
    const page = await fetch(`${status.url}/pet?token=${encodeURIComponent(status.token)}`, { signal: AbortSignal.timeout(3000) });
    assert.equal(page.status, 200);
    const denied = await fetch(`${status.url}/api/state`, { signal: AbortSignal.timeout(3000) });
    assert.equal(denied.status, 401, 'data endpoints need the bridge token');

    assert.deepEqual(await bus.unload('pet-bot'), { ok: true, failures: [] });
    assert.equal(Object.hasOwn(settings.get(), 'petBotEnabled'), false, 'unloaded plugin settings leave the store');
    assert.equal(JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8')).petBotEnabled, true, 'but stay on disk for a reinstall');
    await assert.rejects(fetch(`${status.url}/pet?token=${encodeURIComponent(status.token)}`, { signal: AbortSignal.timeout(3000) }));

    writeFileSync(join(ws, 'MEMORY.md'), '# my notes\n');
    const res = await uninstallModule({ dataDir, settings });
    assert.deepEqual(res.removed.sort(), ['.agents/hooks.json', '.agents/plugins/pet/mcp_config.json', '.agents/plugins/pet/plugin.json']);
    assert.equal(readFileSync(join(ws, 'MEMORY.md'), 'utf8'), '# my notes\n');
    assert.equal(existsSync(join(ws, 'SOUL.md')), true);
  } finally {
    await bus.clear();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('uninstall leaves a hooks.json that no longer belongs to the pet', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-pet-'));
  try {
    const ws = join(dir, 'custom-ws');
    const settings = { get: () => ({ petWorkspaceDir: ws }) };
    const { ensurePetWorkspace } = await import('../plugins/pet-bot/workspace-init.mjs');
    ensurePetWorkspace({ workspaceDir: ws, dataDir: dir, pluginRoot: CORE_DIR });
    writeFileSync(join(ws, '.agents', 'hooks.json'), '{"mine":true}\n');
    const res = await uninstallModule({ dataDir: dir, settings });
    assert.deepEqual(res.removed.sort(), ['.agents/plugins/pet/mcp_config.json', '.agents/plugins/pet/plugin.json']);
    assert.equal(readFileSync(join(ws, '.agents', 'hooks.json'), 'utf8'), '{"mine":true}\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
