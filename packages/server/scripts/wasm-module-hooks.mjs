/**
 * Node ESM loader hooks for running server code (the scraper CLI) outside
 * Cloudflare Workers.
 *
 * The Prisma client is generated with runtime = "workerd", which loads its
 * query compiler with `import("./query_compiler_fast_bg.wasm?module")`: on
 * workerd/wrangler that yields a compiled WebAssembly.Module. Node can't
 * import that, so these hooks turn any `*.wasm?module` import into a module
 * whose default export is the compiled WebAssembly.Module.
 */
export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && /\.wasm\?module$/.test(url)) {
    const fileUrl = url.replace(/\?module$/, '')
    return {
      format: 'module',
      shortCircuit: true,
      source:
        `import { readFileSync } from 'node:fs';\n` +
        `export default new WebAssembly.Module(readFileSync(new URL(${JSON.stringify(fileUrl)})));\n`,
    }
  }
  return nextLoad(url, context)
}
