// Usage: node --import ./scripts/register-wasm.mjs … (or tsx --import …)
import { register } from 'node:module'
register('./wasm-module-hooks.mjs', import.meta.url)
