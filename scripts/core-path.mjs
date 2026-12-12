import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The core checkout is a sibling by default; AGY_MAX_CORE_DIR points tests at any other checkout.
export const CORE_DIR = process.env.AGY_MAX_CORE_DIR
  ? resolve(process.env.AGY_MAX_CORE_DIR)
  : fileURLToPath(new URL('../../agy-max/', import.meta.url));

export const corePath = (...parts) => resolve(CORE_DIR, ...parts);
export const coreUrl = rel => pathToFileURL(corePath(rel));
