/**
 * Company "About" text (company_profile.description) for employers SZN creates
 * itself: scraped and imported brands.
 *
 * Three kinds of bio, and who may write each:
 *   employer  written by the employer in their account: never touched by code.
 *   curated   written by hand for SZN (packages/server/data/company-bios.json,
 *             applied by scripts/company-bios.mjs): never touched by the scraper.
 *   generated the one-line placeholder below, or an older machine template
 *             (isGeneratedBio). Only these may be replaced, and only by a
 *             curated bio.
 * No bio is ever written by an LLM at runtime.
 */
import type { World } from '../../lib/worlds.js'

export type BioHint = { world?: World | null; resort?: string | null; country?: string | null }

/** Where a company hires, as one short phrase ("Méribel, France"), or nothing. */
function wherePhrase(h: BioHint): string {
  const resort = h.resort?.trim()
  const country = h.country?.trim()
  if (resort && country && !resort.toLowerCase().includes(country.toLowerCase())) return ` in ${resort}, ${country}`
  if (resort) return ` in ${resort}`
  if (country) return ` in ${country === 'United States' ? 'the United States' : country === 'United Kingdom' ? 'the United Kingdom' : country}`
  return ''
}

/**
 * The placeholder About text for a new company we have no curated bio for:
 * one calm, true sentence that fits its world (snow, summer, sea, harvest),
 * timeless so it still reads right once the roles have closed.
 */
export function stubBio(name: string, hint: BioHint = {}): string {
  const w = wherePhrase(hint)
  switch (hint.world ?? 'snow') {
    case 'mountain_summer': return `${name} hires seasonal staff for summer${w}.`
    case 'sea': return `${name} hires seasonal crew and staff for work at sea${w}.`
    case 'land': return `${name} hires seasonal staff for the harvest${w}.`
    case 'on_the_road': return `${name} hires seasonal staff${w}.`
    default: return `${name} hires seasonal staff for winter${w}.`
  }
}

const GENERATED: RegExp[] = [
  // stubBio() above
  /^[^\n]{1,255} hires seasonal (?:staff|crew and staff)(?: for (?:winter|summer|the harvest|work at sea))?(?: in [^\n]{1,160})?\.$/,
  // The scraper's first placeholder (until Dec 2026)
  /is hiring for the ski season\.? Jobs are imported automatically/i,
  // The 2026 employers-sheet import template
  /^[^\n]{1,255} is a seasonal employer offering [^\n]{1,120} roles based in [^\n]{1,200}\. Listings sourced via [^\n]{1,80}\.?$/,
]

/** Machine-written placeholder About text (or none): safe to replace with a curated bio. */
export function isGeneratedBio(desc: string | null | undefined): boolean {
  const d = (desc ?? '').trim()
  if (d.length < 20) return true
  return GENERATED.some((re) => re.test(d))
}
