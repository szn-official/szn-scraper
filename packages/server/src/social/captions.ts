// Template captions (docs/brand-voice.md: short and sure, real nouns, no hype,
// British spelling, no exclamation marks, at most one emoji). They go out as written: no LLM runs
// and nobody has to rewrite them (George, 31 Dec 2026). A person can still
// replace one with `social-review.ts caption`.

import { hashtagsFor, seasonFor, SOCIAL_REGIONS, type SocialPerk } from './hashtags.js'
import type { PostDraft, RoleSlide, SocialKind, SocialPlatform } from './types.js'
import { campaignName, withUtm } from './urls.js'

/** Stable small hash (FNV-1a) of a seed, for picking a template variant. */
export function seedIndex(seed: string, n: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return n > 0 ? h % n : 0
}

/** Instagram and TikTok can't link from a caption; Facebook can. */
export function linkFor(draft: Pick<PostDraft, 'kind' | 'linkUrl' | 'suggestedAt'>, platform: SocialPlatform): string {
  return withUtm(draft.linkUrl, platform, campaignName(draft.kind, draft.suggestedAt))
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`

/** "a, b and c" */
function listOf(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

type Ctx = { s: PostDraft['subject']; roles: RoleSlide[]; season: 'winter' | 'summer'; titles: string }
type Template = { id: string; text: (c: Ctx) => string }

const W = (c: Ctx) => (c.season === 'winter' ? 'winter' : 'summer')
const flake = (c: Ctx) => (c.season === 'winter' ? '❄️' : '☀️')

/**
 * Caption templates per format (George, 31 Dec 2026: short, simple, emoji
 * light, no rewriting). One or two lines; the call to action and hashtags are
 * added after. Ids are stored on the post (subject.caption_template) so the
 * next posts can avoid repeating one (CAPTION_TEMPLATE_GAP).
 */
export const CAPTION_TEMPLATES: Record<SocialKind, Template[]> = {
  job_drop: [
    { id: 'job_drop.a', text: c => `${n(Number(c.s.new_jobs), 'new job')} in ${c.s.resort} this week.\n${c.titles}` },
    { id: 'job_drop.b', text: c => `${c.s.resort} is hiring ${flake(c)}\n${c.titles}` },
    { id: 'job_drop.c', text: c => `Fresh in ${c.s.resort}: ${n(Number(c.s.new_jobs), 'new role')}.` },
    { id: 'job_drop.d', text: c => `Your ${W(c)} in ${c.s.resort} starts here.\n${c.titles}` },
  ],
  region_drop: [
    { id: 'region_drop.a', text: c => (c.s.category_label ? `New ${String(c.s.category_label).toLowerCase()} jobs across ${c.s.region_label}.` : `${cap(String(c.s.region_label))} this ${W(c)}: ${n(Number(c.s.new_jobs), 'new job')}.`) },
    { id: 'region_drop.b', text: c => `${n(Number(c.s.new_jobs), 'new role')} across ${c.s.region_label} ${flake(c)}\n${c.s.places_text}.` },
    { id: 'region_drop.c', text: c => `Hiring now in ${c.s.region_label}: ${c.s.places_text}.` },
  ],
  category_drop: [
    { id: 'category_drop.a', text: c => `${c.s.headline}.\n${n(Number(c.s.jobs), 'role')} in ${n(Number(c.s.places), 'place')}.` },
    { id: 'category_drop.b', text: c => `${c.s.label} jobs in ${c.s.places_text}.` },
    { id: 'category_drop.c', text: c => `Looking for ${String(c.s.label).toLowerCase()} work this ${W(c)}? ${n(Number(c.s.jobs), 'role')} are open.` },
  ],
  perk_drop: [
    { id: 'perk_drop.a', text: c => `Jobs with ${c.s.label} ${c.s.perk === 'housing' ? '🏠' : c.s.perk === 'lift_pass' ? '🎿' : ''}`.trim() },
    { id: 'perk_drop.b', text: c => `${n(Number(c.s.jobs), 'role')} with ${c.s.label}, across ${n(Number(c.s.places), 'place')}.` },
    { id: 'perk_drop.c', text: c => `Season jobs with ${c.s.label}.\n${c.titles}` },
  ],
  resort_spotlight: [
    { id: 'resort_spotlight.a', text: c => `${c.s.resort}: ${n(Number(c.s.live_jobs), 'role')} open with ${n(Number(c.s.employers), 'employer')}.` },
    { id: 'resort_spotlight.b', text: c => `Thinking about a ${W(c)} in ${c.s.resort}? ${n(Number(c.s.live_jobs), 'role')} are open today.` },
    { id: 'resort_spotlight.c', text: c => `A season in ${c.s.resort} ${flake(c)}\n${c.titles}` },
  ],
  employer_spotlight: [
    { id: 'employer_spotlight.a', text: c => `${c.s.company} is hiring: ${n(Number(c.s.live_jobs), 'role')} open.` },
    { id: 'employer_spotlight.b', text: c => `${n(Number(c.s.live_jobs), 'role')} open at ${c.s.company}.\n${c.titles}` },
    { id: 'employer_spotlight.c', text: c => `Spotlight: ${c.s.company}.\n${c.titles}` },
  ],
  countdown: [
    { id: 'countdown.a', text: c => `${c.s.days} days until ${c.s.resort} opens.\n${n(Number(c.s.live_jobs), 'role')} still open.` },
    { id: 'countdown.b', text: c => `${c.s.resort} opens in ${c.s.days} days ${flake(c)}` },
    { id: 'countdown.c', text: c => `The lifts at ${c.s.resort} start turning in ${c.s.days} days. Still hiring.` },
  ],
  tip: [
    { id: 'tip.a', text: c => `${c.s.title}.\nThe short version, swipe through.` },
    { id: 'tip.b', text: c => `${c.s.title}: the questions we get asked most.` },
    { id: 'tip.c', text: c => `Saving this one for later? ${c.s.title}.` },
  ],
}

/** A caption template isn't reused within this many posts. */
export const CAPTION_TEMPLATE_GAP = 10

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** The template a post gets: seeded by `seed`, skipping ids in `avoid` (the last posts' templates) while another is free. */
export function pickTemplate(kind: SocialKind, seed: string, avoid: Iterable<string> = []): Template {
  const all = CAPTION_TEMPLATES[kind]
  const skip = new Set(avoid)
  const free = all.filter(t => !skip.has(t.id))
  const pool = free.length ? free : all
  return pool[seedIndex(seed, pool.length)]
}

/** The season the post is about: what most of its role slides' photos want, else the date at its place. */
export function postSeason(draft: Pick<PostDraft, 'slides' | 'subject' | 'suggestedAt'>): 'winter' | 'summer' {
  const wants = draft.slides.map(x => ('photoMeta' in x ? x.photoMeta?.want : null)).filter((w): w is 'winter' | 'summer' => w === 'winter' || w === 'summer')
  if (wants.length) return wants.filter(w => w === 'winter').length >= wants.length / 2 ? 'winter' : 'summer'
  const country = (draft.subject.country as string | null) ?? draft.slides.find((x): x is RoleSlide => x.type === 'role' && !!x.country)?.country ?? null
  return seasonFor(draft.suggestedAt, country)
}

/** Hashtags for a post from its own data (hashtags.ts holds the tables). */
export function postHashtags(draft: Pick<PostDraft, 'kind' | 'slides' | 'subject' | 'suggestedAt'>): string[] {
  const roles = draft.slides.filter((x): x is RoleSlide => x.type === 'role')
  const s = draft.subject
  const byCount = (xs: (string | null | undefined)[]) => {
    const m = new Map<string, number>()
    for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
  }
  const places = s.resort ? [String(s.resort)] : byCount(roles.map(r => r.place))
  const region = s.region ? SOCIAL_REGIONS.find(r => r.key === s.region) : undefined
  return hashtagsFor({
    places,
    regions: region ? [region] : [],
    countries: [s.country as string | null, ...byCount(roles.map(r => r.country))],
    categories: s.category ? [String(s.category)] : byCount(roles.map(r => r.category)),
    perks: s.perk ? [s.perk as SocialPerk['key']] : [],
    season: postSeason(draft),
  })
}

/**
 * Captions, fully templated (George, 31 Dec 2026: no inference, no rewriting).
 * One or two short lines from the format's template (rotated: seeded by the
 * post's dedupe key, skipping the last CAPTION_TEMPLATE_GAP posts' templates),
 * the call to action, and 8-15 hashtags. Instagram/TikTok: "Apply on
 * sznofficial.com, link in bio."; Facebook carries the tagged link, no tags.
 */
export function captionFor(draft: PostDraft, seed: string = draft.dedupeKey, avoid: Iterable<string> = []): { caption: string; captions: PostDraft['captions']; template: string } {
  const roles = draft.slides.filter((x): x is RoleSlide => x.type === 'role')
  const season = postSeason(draft)
  const t = pickTemplate(draft.kind, seed, avoid)
  const uniq = [...new Set(roles.map(r => r.title))]
  const titles = !uniq.length ? '' : uniq.length > 3 ? `${uniq.slice(0, 3).join(', ')} and more.` : `${listOf(uniq)}.`
  const lead = t.text({ s: draft.subject, roles, season, titles }).replace(/\n\.$/, '').trim()
  const cta = draft.kind === 'tip' ? 'Full guide on sznofficial.com, link in bio.' : 'Apply on sznofficial.com, link in bio.'
  const tags = postHashtags(draft).join(' ')
  const caption = [lead, cta, tags].filter(Boolean).join('\n\n')
  const facebook = [lead, `${draft.kind === 'tip' ? 'Read the guide' : 'Apply on sznofficial.com'}: ${linkFor(draft, 'facebook')}`].join('\n\n')
  const title = lead.split('\n')[0].replace(/\s*\p{Extended_Pictographic}\uFE0F?/gu, '').trim()
  return { caption, captions: { facebook, tiktok: caption, tiktok_title: clipRunes(title, 90) }, template: t.id }
}

/** TikTok counts UTF-16 code units ("runes"); trims at a word. */
export function clipRunes(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const word = cut.lastIndexOf(' ')
  return `${(word > max * 0.5 ? cut.slice(0, word) : cut).trimEnd()}…`
}

/** The caption a platform posts: its own override when the reviewer set one, else the main caption. */
export function captionForPlatform(post: { caption: string; captions?: Record<string, string | undefined> | null }, platform: SocialPlatform): string {
  const own = post.captions?.[platform]
  return (own && own.trim()) || post.caption
}

/**
 * A reviewer's new main caption, carried to the other platforms: Facebook
 * gets it without hashtags and "link in bio", plus the tagged link; TikTok
 * gets it as written. The TikTok title is kept.
 */
export function deriveCaptions(text: string, post: Pick<PostDraft, 'kind' | 'linkUrl' | 'suggestedAt'> & { captions?: PostDraft['captions'] | null }): PostDraft['captions'] {
  const fbText = text
    .split('\n')
    .filter(line => !/^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(line))
    .join('\n')
    .replace(/[:,]?\s*link in bio\.?/gi, '.')
    .replace(/\.\./g, '.')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const link = linkFor(post, 'facebook')
  return { ...(post.captions ?? {}), facebook: `${fbText}\n\n${link}`, tiktok: text }
}
