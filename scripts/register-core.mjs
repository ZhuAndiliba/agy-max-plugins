import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { CORE_DIR, corePath } from './core-path.mjs';

const coreRootUrl = pathToFileURL(`${CORE_DIR}/`).href;

// @agy-max/core-src/<path> resolves into the core checkout for integration tests.
register(new URL('./core-src-hooks.mjs', import.meta.url), { data: { root: coreRootUrl } });

// The same resolver the core installs at runtime, so @agy-max/core/<public file> works in tests too.
const { registerPluginResolver } = await import(pathToFileURL(corePath('packages/core/plugin-resolver.mjs')).href);
// Trailing slash matters: the core resolver joins file names onto this base URL.
registerPluginResolver({ libUrl: new URL('lib/', coreRootUrl).href });
