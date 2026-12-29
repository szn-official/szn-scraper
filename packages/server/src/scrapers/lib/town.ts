/**
 * The town a posting names when no known resort does (29 Dec 2026).
 *
 * Holland America Princess posts 200+ Alaska and Yukon roles ("Denali,
 * Alaska, Holland America Denali Lodge"): none is at a ski resort, so the
 * board's "Places in North America" had nothing to show for them. The town
 * is stored as job_post.meta.scraper.place and read as the job's place when
 * there is no resort (EFFECTIVE_RESORT in routers/jobPost/publicQueries.ts),
 * so Filters can offer "Denali", "Anchorage", "Dawson City"...
 *
 * Only for a job with a country (a place is listed under its country's
 * region). Conservative on purpose: a venue, a state, an office or a code is
 * no town, and no town is better than a wrong one. Pure, no I/O; the one-off
 * backfill (work/v9/where/backfill.py) applies the same rule.
 */
import { findCountry } from './geo.js'

const NOT_A_TOWN = /^(all|any|anywhere|various|multiple|multiple locations|several locations|remote|hybrid|tbc|tba|tbd|n\/?a|worldwide|global|international|europe|shipboard|onboard|on board|at sea|offshore|head office|hq|headquarters|home based|home-based|flexible|nationwide)$/i
/** A venue or a department, not a town ("Fairbanks Princess Riverside Lodge", "Rail Services"). */
const VENUE = /&|\b(winery|vineyards?|lodge|hotel|club|beachclub|services?|office|resort|inn|camp|station|community|transportation|headquarters|marina|hostel|restaurant|cafe|shop|store|warehouse|operations|tours?|hall)\b/i
/** A region, not a town ("San Jose Province", "Denver Metro Area"). */
const AREA = /\b(province|region|county|metro|area|greater|state|territory|district|parish)\b/i
const US_STATES = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'georgia', 'hawaii',
  'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
  'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york',
  'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota',
  'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
])

function tidy(part: string): string {
  // "AU Berri" (Vinarchy): a country code in front of the town.
  return part.replace(/\s+/g, ' ').trim().replace(/^[A-Z]{2,3}\s+(?=\S)/, '')
}

/** Is this comma part a town name (not a country, state, venue, address or placeholder)? */
export function isTownName(part: string, country?: string | null): boolean {
  const t = tidy(part)
  if (t.length < 2 || t.length > 40) return false
  if (t.split(' ').length > 3) return false
  if (NOT_A_TOWN.test(t)) return false
  // A venue ("The Peligoni Club"), not a town.
  if (/^the\s/i.test(t)) return false
  if (VENUE.test(t) || AREA.test(t)) return false
  // Street addresses, postcodes, "Building 2".
  if (/\d/.test(t)) return false
  // Codes ("CAN", "AZ").
  if (/^[A-Z]{2,3}$/.test(t)) return false
  if (country && t.toLowerCase() === country.trim().toLowerCase()) return false
  if (US_STATES.has(t.toLowerCase())) return false
  // A country, a state or a province ("Alaska", "Yukon Territory", "CO").
  if (findCountry(t, true)) return false
  return true
}

/**
 * The posting's town: its city field, else the first part of its location
 * text that is a town ("Fairbanks, Alaska, Fairbanks Princess Riverside
 * Lodge" -> "Fairbanks"; "The Peligoni Club, Zakynthos, ..." -> "Zakynthos").
 * Undefined without a country.
 */
export function townOf(p: { city?: string | null; locationText?: string | null }, country?: string | null): string | undefined {
  if (!country?.trim()) return undefined
  const parts = [p.city ?? '', ...(p.locationText ?? '').split(/[,|]/)]
  for (const part of parts) {
    if (isTownName(part, country)) return tidy(part)
  }
  return undefined
}
