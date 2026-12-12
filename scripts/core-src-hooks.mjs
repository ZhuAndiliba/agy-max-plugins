const PREFIX = '@agy-max/core-src/';
let root = '';

// Test-only escape hatch into core internals; plugin runtime code must use @agy-max/core/<public file> instead.
export async function initialize(data) {
  root = data.root;
}

export async function resolve(specifier, context, nextResolve) {
  if (!specifier.startsWith(PREFIX)) return nextResolve(specifier, context);
  const rel = specifier.slice(PREFIX.length);
  if (!rel || rel.split('/').some(part => !part || part === '.' || part === '..')) {
    const error = new Error(`Invalid core-src path ${rel}`);
    error.code = 'ERR_MODULE_NOT_FOUND';
    throw error;
  }
  return { url: new URL(rel, root).href, shortCircuit: true };
}
