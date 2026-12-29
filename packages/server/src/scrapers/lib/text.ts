const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', euro: '€', pound: '£', bull: '•',
  eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', uuml: 'ü', ouml: 'ö', auml: 'ä', aring: 'å',
  oelig: 'œ', aelig: 'æ', euml: 'ë', iuml: 'ï', icirc: 'î', ucirc: 'û', ugrave: 'ù', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú',
  ntilde: 'ñ', szlig: 'ß', oslash: 'ø', laquo: '«', raquo: '»', deg: '°', middot: '·', rsaquo: '›', lsaquo: '‹', times: '×', shy: '',
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : m
    }
    return ENTITIES[code.toLowerCase()] ?? m
  })
}

/** Convert job-description HTML to readable plain text with paragraph breaks. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return ''
  let s = html
  // Some feeds double-encode HTML (&lt;p&gt;)
  if (/&lt;\/?[a-z]/i.test(s) && !/<\/?[a-z][^>]*>/i.test(s)) s = decodeEntities(s)
  s = s
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|ul|ol|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  s = decodeEntities(s)
  // Decoding can turn escaped markup in a feed (&lt;img onerror=…&gt;) into
  // real tags. Descriptions are stored as plain text, so drop anything
  // tag-shaped that decoding produced.
  s = s.replace(/<\/?[a-z][^>]*>|<!--[\s\S]*?-->/gi, '')
  return s
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`
}

/** Canonical form of a job URL used as the dedupe key. */
export function canonicalUrl(u: string): string {
  try {
    const url = new URL(u)
    url.hash = ''
    for (const p of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|source$|src$|promotion$|gh_src$|lang$)/i.test(p)) url.searchParams.delete(p)
    }
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1)
    return url.toString()
  } catch {
    return u.trim()
  }
}

/** Tiny tag extractor for flat RSS/XML feeds (no dependency on an XML lib). */
export function xmlItems(xml: string, tag = 'item'): string[] {
  const re = new RegExp(`<${tag}[\\s>][\\s\\S]*?<\\/${tag}>`, 'g')
  return xml.match(re) ?? []
}

export function xmlText(block: string, tag: string): string | undefined {
  const esc = tag.replace(/[:]/g, '\\:')
  const m = block.match(new RegExp(`<${esc}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${esc}>`))
  if (!m) return undefined
  let v = m[1].trim()
  const cdata = v.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/)
  if (cdata) v = cdata[1]
  else v = decodeEntities(v)
  return v.trim() || undefined
}
