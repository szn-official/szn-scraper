/**
 * The guides' small markdown subset, parsed to plain data (no HTML strings,
 * so nothing is ever injected; components/guides/guide-body.tsx draws it).
 * Pure; tested in packages/server/test/guides.test.ts.
 *
 * Blocks are separated by blank lines:
 *   ## Heading / ### Heading
 *   - item / 1. item        (one item per line)
 *   > callout text          (one paragraph, may span lines)
 *   | a | b |               (pipe table; the first row is the header, a
 *   | --- | --- |            separator row of dashes is skipped)
 *   ![](image-key)          (a photo from lib/guides/images.ts, on its own)
 *   anything else           (a paragraph)
 * Inline: **bold** and [text](/path or https://…).
 */

export type Inline =
  | { t: "text"; v: string }
  | { t: "bold"; v: string }
  | { t: "link"; v: string; href: string; external: boolean };

export type Block =
  | { t: "h2"; id: string; text: string }
  | { t: "h3"; id: string; text: string }
  | { t: "p"; inl: Inline[] }
  | { t: "ul"; items: Inline[][] }
  | { t: "ol"; items: Inline[][] }
  | { t: "callout"; inl: Inline[] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "img"; key: string };

const IMG = /^!\[\]\(([a-z0-9-]+)\)$/;

export function slugifyHeading(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ t: "text", v: s.slice(last, at) });
    if (m[1] !== undefined) out.push({ t: "bold", v: m[1] });
    else {
      const href = m[3];
      out.push({ t: "link", v: m[2], href, external: /^https?:\/\//.test(href) });
    }
    last = at + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

export function parseBody(src: string): Block[] {
  const blocks: Block[] = [];
  const used = new Set<string>();
  const uniqueId = (text: string) => {
    const base = slugifyHeading(text) || "section";
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    return id;
  };

  for (const chunk of src.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const first = lines[0];
    const img = lines.length === 1 ? IMG.exec(first) : null;
    if (img) {
      blocks.push({ t: "img", key: img[1] });
    } else if (first.startsWith("### ")) {
      const text = first.slice(4).trim();
      blocks.push({ t: "h3", id: uniqueId(text), text });
      if (lines.length > 1) blocks.push({ t: "p", inl: parseInline(lines.slice(1).join(" ")) });
    } else if (first.startsWith("## ")) {
      const text = first.slice(3).trim();
      blocks.push({ t: "h2", id: uniqueId(text), text });
      if (lines.length > 1) blocks.push({ t: "p", inl: parseInline(lines.slice(1).join(" ")) });
    } else if (lines.every((l) => l.startsWith("- "))) {
      blocks.push({ t: "ul", items: lines.map((l) => parseInline(l.slice(2).trim())) });
    } else if (lines.every((l) => /^\d+\.\s/.test(l))) {
      blocks.push({ t: "ol", items: lines.map((l) => parseInline(l.replace(/^\d+\.\s+/, ""))) });
    } else if (first.startsWith("> ")) {
      blocks.push({ t: "callout", inl: parseInline(lines.map((l) => l.replace(/^>\s?/, "")).join(" ")) });
    } else if (lines.every((l) => l.startsWith("|"))) {
      const rows = lines.filter((l) => !/^\|[\s|:-]+\|$/.test(l)).map(cells);
      const [head, ...rest] = rows;
      blocks.push({ t: "table", head: head.map(parseInline), rows: rest.map((r) => r.map(parseInline)) });
    } else {
      blocks.push({ t: "p", inl: parseInline(lines.join(" ")) });
    }
  }
  return blocks;
}

/** Plain text of a body (word counts, descriptions). */
export function bodyText(src: string): string {
  return src
    .replace(/^!\[\]\([^)]*\)$/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^#{2,3}\s+/gm, "")
    .replace(/^[->]\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/-{3,}/g, " ");
}

export function wordCount(s: string): number {
  return (s.match(/[A-Za-zÀ-ÿ0-9£€$'’-]+/g) ?? []).length;
}

/** Every link target in a body, in order. */
export function bodyLinks(src: string): string[] {
  return Array.from(src.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g), (m) => m[1]);
}

/** Every photo key a body places (![](key) lines), in order. */
export function bodyImages(src: string): string[] {
  return Array.from(src.matchAll(/^!\[\]\(([a-z0-9-]+)\)$/gm), (m) => m[1]);
}
