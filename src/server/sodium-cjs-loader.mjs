/**
 * Node.js ESM loader hook that redirects libsodium-wrappers-sumo
 * to its CJS build, bypassing the broken ESM bundle.
 *
 * Usage: node --import ./src/server/sodium-cjs-loader.mjs ...
 * Or via tsx: tsx --import ./src/server/sodium-cjs-loader.mjs ...
 */

const SUMO_ESM = '/libsodium-wrappers-sumo/dist/modules-sumo-esm/libsodium-wrappers.mjs';
const SUMO_CJS = '/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js';

export async function resolve(specifier, context, nextResolve) {
  const result = await nextResolve(specifier, context);
  if (result.url && result.url.includes(SUMO_ESM)) {
    return { ...result, url: result.url.replace(SUMO_ESM, SUMO_CJS) };
  }
  return result;
}
