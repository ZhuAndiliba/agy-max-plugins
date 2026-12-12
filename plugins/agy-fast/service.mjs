import { join } from 'node:path';

const vendorDir = join(import.meta.dirname, 'vendor', 'agy-fast');

// Installs or refreshes the managed agy-fast copy while this plugin is installed and the agyFast switch is on.
// A user's own agy-fast install is detected by the core helper and left as the user set it up.
export async function registerModule(bus, ctx) {
  const { syncBundledAgyFast } = await import('@agy-max/core/agy-fast-bundle.mjs');
  const sync = () => {
    const opts = ctx.settings.get();
    try {
      syncBundledAgyFast({ home: ctx.home, enabled: opts.enabled !== false && opts.agyFast !== false, vendorDir });
    } catch (error) {
      console.error('[agy-max] agy-fast sync failed', error);
    }
  };
  sync();
  bus.on('settings.changed', 'agy-fast', (value, { patch } = {}) => {
    if (patch && (Object.hasOwn(patch, 'agyFast') || Object.hasOwn(patch, 'enabled'))) sync();
  });
}

// Uninstalling the plugin removes only the managed copy and brings back a parked user install.
export async function uninstallModule(ctx) {
  const { cleanupBundledAgyFast } = await import('@agy-max/core/agy-fast-bundle.mjs');
  return cleanupBundledAgyFast({ home: ctx.home });
}
