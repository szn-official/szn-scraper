import { inflateSync, constants } from 'node:zlib'

/**
 * Whether a PNG is a light logo made for dark backgrounds: mostly transparent,
 * and (nearly) every visible pixel near-white. On SZN's white logo tile it
 * shows as an empty square (Solitude, Compagnie des Alpes; 27 Dec 2026).
 *
 * Works on the first bytes of the file (the enricher reads 64 KB with a Range
 * request): rows that are present are decoded, the rest ignored. 8-bit
 * non-interlaced PNGs only; anything else returns false (not judged).
 */
export function pngIsLight(buf: Uint8Array, opts: { minTransparent?: number; minWhiteOfVisible?: number } = {}): boolean {
  const px = pngPixels(buf)
  if (!px || px.total < 64) return false
  const minTransparent = opts.minTransparent ?? 0.2
  const minWhite = opts.minWhiteOfVisible ?? 0.9
  if (px.visible === 0) return false
  return px.transparent / px.total >= minTransparent && px.white / px.visible >= minWhite
}

interface PixelStats { total: number; transparent: number; visible: number; white: number }

function pngPixels(b: Uint8Array): PixelStats | null {
  if (b.length < 33 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let off = 8
  let width = 0, height = 0, depth = 0, color = 0, interlace = 0
  let palette: Uint8Array | null = null
  let trns: Uint8Array | null = null
  const idat: Uint8Array[] = []
  while (off + 8 <= b.length) {
    const len = dv.getUint32(off)
    const type = String.fromCharCode(b[off + 4], b[off + 5], b[off + 6], b[off + 7])
    const start = off + 8
    const data = b.subarray(start, Math.min(start + len, b.length))
    if (type === 'IHDR') {
      width = dv.getUint32(start); height = dv.getUint32(start + 4)
      depth = b[start + 8]; color = b[start + 9]; interlace = b[start + 12]
    } else if (type === 'PLTE') palette = data
    else if (type === 'tRNS') trns = data
    else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    off = start + len + 4
  }
  if (!width || !height || depth !== 8 || interlace !== 0 || !idat.length) return null
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color]
  if (!channels) return null
  let raw: Uint8Array
  try {
    const all = new Uint8Array(idat.reduce((n, c) => n + c.length, 0))
    let p = 0
    for (const c of idat) { all.set(c, p); p += c.length }
    raw = inflateSync(all, { finishFlush: constants.Z_SYNC_FLUSH })
  } catch {
    return null
  }
  const stride = width * channels
  const rows = Math.min(height, Math.floor(raw.length / (stride + 1)))
  if (rows < 1) return null
  const prev = new Uint8Array(stride)
  const cur = new Uint8Array(stride)
  const st: PixelStats = { total: 0, transparent: 0, visible: 0, white: 0 }
  for (let y = 0; y < rows; y++) {
    const ft = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0
      const up = prev[i]
      const c = i >= channels ? prev[i - channels] : 0
      let v = line[i]
      if (ft === 1) v += a
      else if (ft === 2) v += up
      else if (ft === 3) v += (a + up) >> 1
      else if (ft === 4) { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c }
      cur[i] = v & 0xff
    }
    for (let x = 0; x < width; x++) {
      let r: number, g: number, bl: number, al = 255
      const o = x * channels
      if (color === 6) { r = cur[o]; g = cur[o + 1]; bl = cur[o + 2]; al = cur[o + 3] }
      else if (color === 2) { r = cur[o]; g = cur[o + 1]; bl = cur[o + 2] }
      else if (color === 4) { r = g = bl = cur[o]; al = cur[o + 1] }
      else if (color === 0) { r = g = bl = cur[o] }
      else {
        const k = cur[o]
        if (!palette || k * 3 + 2 >= palette.length) return null
        r = palette[k * 3]; g = palette[k * 3 + 1]; bl = palette[k * 3 + 2]
        al = trns && k < trns.length ? trns[k] : 255
      }
      st.total++
      if (al < 32) { st.transparent++; continue }
      st.visible++
      if (0.299 * r + 0.587 * g + 0.114 * bl > 225) st.white++
    }
    prev.set(cur)
  }
  return st
}
