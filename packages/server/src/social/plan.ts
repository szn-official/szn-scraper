// Picks what goes out: pure, no I/O. scripts/social-review.ts `generate` reads
// the jobs, recent posts, resorts and guides, calls planPosts(), renders the
// slides and stores each draft as a 'pending' sznapp.social_post row.

import { resortKey } from '../lib/facets.js'
import { CAPTION_TEMPLATE_GAP, captionFor } from './captions.js'
import { categoryLabel, regionOf, SOCIAL_PERKS, type SocialPerk } from './hashtags.js'
import { assignPhotos, type PhotoCatalogue } from './photos.js'
import { deskRoleReason } from './job-filters.js'
import { cleanTitle, perkChips } from './text.js'
import {
  DEFAULT_PLATFORMS, JOB_DEDUPE_DAYS, MAX_SLIDES, SUBJECT_REST_DAYS,
  type PostDraft, type SocialPlatform, type RoleSlide, type Slide, type SocialKind,
} from './types.js'
import { companyPath, guidePath, jobsPath, urlLabel } from './urls.js'

export type JobRow = {
  id: string
  title: string
  companyId: string
  company: string
  logo: string | null
  /** Effective place: location row, else the scraper's resort, else its town. */
  resort: string | null
  country: string | null
  category: string | null
  pay: string | null
  housing: boolean
  startDate: string | null
  createdAt: string
  language: string | null
  world: string | null
  status: string
  hidden: boolean
  filled: boolean
  closedAt: string | null
  deadline: string | null
  endDate: string | null
  /** First few hundred characters of the description (closed / full wording check). */
  text: string
  /** The employer has a real SZN account (not a scraped profile). */
  companyHasAccount: boolean
  companyBio?: string | null
  /** job_post.season (winter_north, summer_north, winter_south, year_round): which season the photo shows. */
  season?: string | null
  /** The job's own photo from its posting, only when the caller checked it is a usable photo. */
  image?: string | null
  /** SZN's default photo for the job's kind of work (job_post.photo slug, /images/jobs). */
  scenePhoto?: string | null
  /** job_category.id (the /jobs?category= filter). */
  categoryId?: string | null
  /** job_post.perks.lift_pass / .meals (perks.ts). */
  liftPass?: boolean
  meals?: boolean
  /** job_post.perks (perks.ts flags), for the role slide's perk chips. Missing: housing / liftPass / meals stand in. */
  perks?: Record<string, unknown> | null
}

/** A post already in sznapp.social_post. `template` = subject.caption_template (captions.ts), so captions don't repeat. */
export type RecentPost = { kind: SocialKind; featureKeys: string[]; createdAt: string; status: string; template?: string | null }

export type ResortInfo = { name: string; country: string | null; photo: string | null; opensOn: string | null }

export type GuideInfo = { slug: string; title: string; dek: string; category: string; faq: { q: string; a: string }[] }

export type PlanInput = {
  now: Date
  jobs: JobRow[]
  /** "New" means created at or after this. */
  newSince: Date
  recent: RecentPost[]
  resorts: ResortInfo[]
  guides: GuideInfo[]
  /** Kinds to try, in order. Default: rotation (rotateKinds), least recently posted format first. */
  kinds?: SocialKind[]
  maxPosts?: number
  /** Default DEFAULT_PLATFORMS (Instagram + Facebook; TikTok postponed). */
  platforms?: SocialPlatform[]
  /** Season-aware place photos for every slide (photos.ts). Without it only covers get ResortInfo.photo. */
  photos?: PhotoCatalogue
}

const DAY = 86_400_000

/** Wording that means a role is not actively hiring (George, 29 Dec 2026: never show full or closed roles). */
const CLOSED_TITLE = /\b(filled|closed|waitlist|wait list|reserve list|talent pool|pourvu|complet)\b/i
const CLOSED_TEXT = /(fully (recruited|booked|staffed)|applications? (are |is )?(now )?closed|position (has been )?filled|no longer (accepting|recruiting|hiring)|recruitment (is )?(now )?closed|we are full|poste pourvu)/i

/**
 * True when a job may be featured: live, visible, not full, not closed, not past its deadline or end,
 * and seasonal resort work (not an office / tech role: job-filters.ts, George 1 Jan 2027).
 * Every post and every count on a slide is built from featurable jobs only.
 */
export function isFeaturable(job: JobRow, now: Date): boolean {
  if (job.status !== 'active' || job.hidden || job.filled || job.closedAt) return false
  if (deskRoleReason(job.title, job.category)) return false
  if (job.deadline && new Date(job.deadline).getTime() < now.getTime()) return false
  if (job.endDate && new Date(job.endDate).getTime() < now.getTime()) return false
  if (CLOSED_TITLE.test(job.title) || CLOSED_TEXT.test(job.text)) return false
  return true
}

/** Mon: two drops + an employer; Wed: a drop + a resort + a countdown; Fri: two drops + a tip. */
export function defaultKinds(now: Date): SocialKind[] {
  switch (now.getUTCDay()) {
    case 1: return ['job_drop', 'job_drop', 'employer_spotlight']
    case 3: return ['job_drop', 'resort_spotlight', 'countdown']
    case 5: return ['job_drop', 'job_drop', 'tip']
    default: return ['job_drop']
  }
}

/**
 * Formats in the order the rotation prefers when none has been posted yet.
 * George, 31 Dec 2026: mix the content up (place, region, job type, perk,
 * spotlights, countdowns, tips) so consecutive posts differ.
 */
export const FORMAT_ROTATION: SocialKind[] = ['job_drop', 'category_drop', 'region_drop', 'perk_drop', 'resort_spotlight', 'employer_spotlight', 'countdown', 'tip']

/**
 * Every format, least recently posted first (never-posted formats first, in
 * FORMAT_ROTATION order). The generator builds the first ones that have
 * enough material, one of each per run, so a format just posted goes to the
 * back and consecutive posts differ. Rejected posts don't count.
 */
export function rotateKinds(recent: RecentPost[]): SocialKind[] {
  const last = new Map<SocialKind, number>()
  for (const p of recent) {
    if (p.status === 'rejected') continue
    const t = new Date(p.createdAt).getTime()
    if (t > (last.get(p.kind) ?? -Infinity)) last.set(p.kind, t)
  }
  return [...FORMAT_ROTATION].sort((a, b) => (last.get(a) ?? -Infinity) - (last.get(b) ?? -Infinity) || FORMAT_ROTATION.indexOf(a) - FORMAT_ROTATION.indexOf(b))
}

/** A resort, region, job category or perk rests this long after any post featured it, whatever the format. */
export const TOPIC_REST_DAYS = 7
/** A place on a multi-place post's cover isn't the subject of the next posts within this many days. */
export const COVER_REST_DAYS = 3

/** "2026-12-30T18:00" in Europe/London, as a UTC ISO string (handles BST). */
export function londonTime(day: Date, hh: number, mm: number): string {
  const guess = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hh, mm))
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(guess)
  const h = Number(parts.find(p => p.type === 'hour')?.value ?? hh)
  const offsetHours = h - hh // 1 in BST, 0 in GMT
  return new Date(guess.getTime() - offsetHours * 3_600_000).toISOString()
}

/** Slots for this run's posts: today 18:00, tomorrow 12:30 and 18:00, then the day after (London). Past slots are skipped. */
export function suggestedSlots(now: Date, n: number): string[] {
  const out: string[] = []
  for (let d = 0; out.length < n && d < 7; d++) {
    const day = new Date(now.getTime() + d * DAY)
    for (const [h, m] of d === 0 ? [[18, 0]] : [[12, 30], [18, 0]]) {
      const iso = londonTime(day, h, m)
      if (new Date(iso).getTime() > now.getTime() + 30 * 60_000 && out.length < n) out.push(iso)
    }
  }
  return out
}

/** The two daily posting slots, London time (George, 31 Dec 2026: 12:30 and 18:00). */
export const POST_SLOTS: readonly (readonly [number, number])[] = [[12, 30], [18, 0]]

/**
 * The next `n` posting slots (12:30 / 18:00 London) at or after `from`, skipping
 * slots already taken by another post (any time within 30 minutes of a slot
 * counts as that slot). A slot that started up to `graceMin` minutes ago still
 * counts, so a publish run that starts a little late takes its own slot.
 */
export function freeSlots(from: Date, n: number, taken: (string | null | undefined)[] = [], graceMin = 0): string[] {
  const busy = taken.filter((t): t is string => !!t).map(t => new Date(t).getTime()).filter(t => !Number.isNaN(t))
  const out: string[] = []
  const start = from.getTime() - graceMin * 60_000
  for (let d = 0; out.length < n && d < 60; d++) {
    const day = new Date(from.getTime() + d * DAY)
    for (const [h, m] of POST_SLOTS) {
      const iso = londonTime(day, h, m)
      const t = new Date(iso).getTime()
      if (t < start || out.length >= n) continue
      if (busy.some(b => Math.abs(b - t) < 30 * 60_000)) continue
      out.push(iso)
    }
  }
  return out
}

function monthYear(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** "21 Nov 2026" (British, UTC so it never shifts a day). */
export function dayMonthYear(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** Shortens text to max characters at a sentence end when it can, else at a word, with an ellipsis. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const sentence = cut.lastIndexOf('. ')
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1)
  const word = cut.lastIndexOf(' ')
  return `${cut.slice(0, word > 0 ? word : max).replace(/[,;:\s]+$/, '')}…`
}

export function roleSlide(job: JobRow, now: Date): RoleSlide {
  const raw = job.title.replace(/\s+/g, ' ').trim()
  const title = cleanTitle(raw, { place: job.resort, country: job.country, employer: job.company })
  return {
    type: 'role',
    jobId: job.id,
    title,
    ...(title !== raw ? { titleRaw: raw } : {}),
    employer: job.company.trim(),
    logo: job.logo,
    place: job.resort,
    country: job.country,
    pay: job.pay?.trim() ? job.pay.trim().slice(0, 40) : null,
    housing: job.housing,
    perks: perkChips({
      pay: job.pay,
      perks: job.perks ?? { accommodation: job.housing || undefined, lift_pass: job.liftPass || undefined, meals: job.meals || undefined },
      season: job.season,
    }),
    start: job.startDate && new Date(job.startDate).getTime() > now.getTime() ? monthYear(job.startDate) : null,
    category: job.category,
  }
}

/**
 * Orders roles for slides: English titles first (the posts are in English),
 * then the ones with a logo, pay or housing to show, newest first; at most
 * two per employer so one big employer doesn't fill the carousel.
 */
export function pickRoles(jobs: JobRow[], n: number, maxPerEmployer = 2, maxPerPlace = Infinity): JobRow[] {
  const score = (j: JobRow) => ((j.language ?? 'en') === 'en' ? 4 : 0) + (j.logo ? 2 : 0) + (j.pay ? 1 : 0) + (j.housing ? 1 : 0)
  const sorted = [...jobs].sort((a, b) => score(b) - score(a) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
  const perEmployer = new Map<string, number>()
  const perPlace = new Map<string, number>()
  const out: JobRow[] = []
  for (const j of sorted) {
    if (out.length >= n) break
    const k = j.companyId
    const pk = resortKey(j.resort ?? '')
    if ((perEmployer.get(k) ?? 0) >= maxPerEmployer || (perPlace.get(pk) ?? 0) >= maxPerPlace) continue
    perEmployer.set(k, (perEmployer.get(k) ?? 0) + 1)
    perPlace.set(pk, (perPlace.get(pk) ?? 0) + 1)
    out.push(j)
  }
  return out
}

/** Puts each role's blurb (jobId -> text, from text.ts jobBlurb) on its slide; a blurb already there (a reviewer's) stays. */
export function withBlurbs(slides: Slide[], blurbs: Map<string, string>): Slide[] {
  return slides.map(s => (s.type === 'role' && s.blurb == null && blurbs.get(s.jobId) ? { ...s, blurb: blurbs.get(s.jobId)! } : s))
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

/** Feature keys used by live (not rejected) posts of a kind within the window. */
function usedKeys(recent: RecentPost[], kind: SocialKind, days: number, now: Date): Set<string> {
  const since = now.getTime() - days * DAY
  const out = new Set<string>()
  for (const p of recent) {
    if (p.kind !== kind || p.status === 'rejected' || new Date(p.createdAt).getTime() < since) continue
    for (const k of p.featureKeys) out.add(k)
  }
  return out
}

function groupByResort(jobs: JobRow[]): Map<string, { name: string; country: string | null; jobs: JobRow[] }> {
  const m = new Map<string, { name: string; country: string | null; jobs: JobRow[] }>()
  for (const j of jobs) {
    if (!j.resort?.trim()) continue
    const k = resortKey(j.resort)
    const g = m.get(k) ?? { name: j.resort.trim(), country: j.country, jobs: [] }
    g.jobs.push(j)
    if (!g.country && j.country) g.country = j.country
    m.set(k, g)
  }
  return m
}

function topLabels(jobs: JobRow[], n: number): string[] {
  const c = new Map<string, number>()
  for (const j of jobs) if (j.category) c.set(j.category, (c.get(j.category) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k)
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Minimum new roles in one place for a "new jobs in <place>" carousel. */
export const MIN_DROP = 3

/** Builds this run's drafts. Never features a job twice per kind inside JOB_DEDUPE_DAYS. */
export function planPosts(input: PlanInput): PostDraft[] {
  const { now } = input
  const kinds = input.kinds ?? rotateKinds(input.recent)
  const maxPosts = Math.max(0, input.maxPosts ?? 3)
  const live = input.jobs.filter(j => isFeaturable(j, now))
  const resortInfo = new Map(input.resorts.map(r => [resortKey(r.name), r]))
  const jobsById = new Map(live.map(j => [j.id, j]))
  const slots = suggestedSlots(now, Math.max(maxPosts, 1))
  const drafts: PostDraft[] = []
  // Subjects and jobs taken by this run, so two drafts never repeat each other.
  const takenSubjects = new Set<string>()
  const takenJobs = new Map<SocialKind, Set<string>>()
  const blockedJobs = (kind: SocialKind) => {
    const used = usedKeys(input.recent, kind, JOB_DEDUPE_DAYS, now)
    for (const id of takenJobs.get(kind) ?? []) used.add(`job:${id}`)
    return used
  }
  const blockedSubjects = (kind: SocialKind) => usedKeys(input.recent, kind, SUBJECT_REST_DAYS[kind], now)
  // Any format: a resort / region / category / perk featured in the last week, a cover place in the last 3 days.
  // Map: topic -> when it was last featured (has() = resting; the time ranks cover places).
  const recentTopics = new Map<string, number>()
  const mark = (k: string, t: number) => recentTopics.set(k, Math.max(t, recentTopics.get(k) ?? -Infinity))
  for (const p of input.recent) {
    if (p.status === 'rejected') continue
    const t = new Date(p.createdAt).getTime()
    const age = now.getTime() - t
    for (const k of p.featureKeys) {
      if (/^(resort|region|category|perk):/.test(k) && age < TOPIC_REST_DAYS * DAY) mark(k, t)
      if (k.startsWith('place:') && age < COVER_REST_DAYS * DAY) mark(`resort:${k.slice(6)}`, t)
    }
  }
  // Caption templates of the last posts (newest first), so the next ones read differently.
  const templates = input.recent.filter(p => p.template && p.status !== 'rejected').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(p => p.template!)
  const take = (d: PostDraft) => {
    drafts.push(d)
    templates.unshift(String(d.subject.caption_template ?? ''))
    for (const k of d.featureKeys) {
      if (k.startsWith('job:')) {
        const set = takenJobs.get(d.kind) ?? new Set<string>()
        set.add(k.slice(4))
        takenJobs.set(d.kind, set)
      } else {
        takenSubjects.add(`${d.kind}|${k}`)
        const t = now.getTime() + drafts.length
        if (/^(resort|region|category|perk):/.test(k)) mark(k, t)
        if (k.startsWith('place:')) mark(`resort:${k.slice(6)}`, t)
      }
    }
  }

  const tried = new Set<SocialKind>()
  for (const kind of kinds) {
    if (drafts.length >= maxPosts) break
    // A rotated run posts each format once; an explicit --kinds list may repeat one.
    if (!input.kinds && tried.has(kind)) continue
    tried.add(kind)
    const suggestedAt = slots[drafts.length] ?? slots[slots.length - 1] ?? now.toISOString()
    const d = buildOne(kind, { input, live, jobsById, resortInfo, suggestedAt, blockedJobs: blockedJobs(kind), blockedSubjects: blockedSubjects(kind), takenSubjects, recentTopics, avoidTemplates: templates.slice(0, CAPTION_TEMPLATE_GAP - 1) })
    if (d) take(d)
  }
  return drafts
}

type Ctx = {
  input: PlanInput
  live: JobRow[]
  jobsById: Map<string, JobRow>
  resortInfo: Map<string, ResortInfo>
  suggestedAt: string
  blockedJobs: Set<string>
  blockedSubjects: Set<string>
  takenSubjects: Set<string>
  /** Topics (resort:/region:/category:/perk:) any post featured lately: no format repeats them. */
  recentTopics: Map<string, number>
  /** Caption template ids of the last posts. */
  avoidTemplates: string[]
}

function buildOne(kind: SocialKind, c: Ctx): PostDraft | null {
  switch (kind) {
    case 'job_drop': return jobDrop(c)
    case 'region_drop': return regionDrop(c)
    case 'category_drop': return categoryDrop(c)
    case 'perk_drop': return perkDrop(c)
    case 'resort_spotlight': return resortSpotlight(c)
    case 'employer_spotlight': return employerSpotlight(c)
    case 'countdown': return countdown(c)
    case 'tip': return tip(c)
  }
}

/** A place we can show: a cover photo from the caller, or any photo of it in the catalogue. */
const hasPlacePhoto = (c: Ctx, key: string) => !!c.resortInfo.get(key)?.photo || !!c.input.photos?.byPlace.get(key)?.length

const subjectFree = (c: Ctx, kind: SocialKind, key: string) => !c.blockedSubjects.has(key) && !c.takenSubjects.has(`${kind}|${key}`) && !c.recentTopics.has(key)

type PhotoPlace = { place: string | null; country: string | null; seasonDate?: string | null }

function finish(kind: SocialKind, c: Ctx, d: Omit<PostDraft, 'kind' | 'platforms' | 'caption' | 'captions' | 'suggestedAt'>, where?: PhotoPlace): PostDraft {
  const slides = c.input.photos
    ? assignPhotos(d.slides, { catalogue: c.input.photos, jobs: c.jobsById, now: c.input.now, place: where?.place ?? null, country: where?.country ?? null, seasonDate: where?.seasonDate })
    : d.slides
  const draft: PostDraft = { kind, platforms: [...(c.input.platforms ?? DEFAULT_PLATFORMS)], suggestedAt: c.suggestedAt, caption: '', captions: {}, ...d, slides }
  const cap = captionFor(draft, draft.dedupeKey, c.avoidTemplates)
  return { ...draft, subject: { ...draft.subject, caption_template: cap.template }, caption: cap.caption, captions: cap.captions }
}

function jobDrop(c: Ctx): PostDraft | null {
  const { now, newSince } = c.input
  const fresh = c.live.filter(j => new Date(j.createdAt).getTime() >= newSince.getTime() && !c.blockedJobs.has(`job:${j.id}`))
  const groups = [...groupByResort(fresh).entries()]
    .filter(([k, g]) => g.jobs.length >= MIN_DROP && subjectFree(c, 'job_drop', `resort:${k}`))
    .sort((a, b) => b[1].jobs.length - a[1].jobs.length || a[0].localeCompare(b[0]))
  const pick = groups[0]
  if (!pick) return null
  const [key, g] = pick
  const roles = pickRoles(g.jobs, MAX_SLIDES - 2)
  const n = g.jobs.length
  const info = c.resortInfo.get(key)
  const link = jobsPath({ resort: g.name })
  const slides: Slide[] = [
    { type: 'cover', eyebrow: 'New this week', title: `${plural(n, 'new job')} in ${g.name}`, subtitle: g.country, photo: info?.photo ?? null },
    ...roles.map(j => roleSlide(j, now)),
    { type: 'cta', title: `See every role in ${g.name}`, subtitle: 'Apply on SZN.', urlLabel: urlLabel('/jobs') },
  ]
  return finish('job_drop', c, {
    dedupeKey: `job_drop:${key}:${isoDay(now)}`,
    subject: { resort: g.name, country: g.country, new_jobs: n },
    featureKeys: [`resort:${key}`, ...roles.map(j => `job:${j.id}`)],
    slides,
    linkUrl: link,
  }, { place: g.name, country: g.country })
}

function resortSpotlight(c: Ctx): PostDraft | null {
  const { now } = c.input
  const groups = [...groupByResort(c.live).entries()]
    .filter(([k, g]) => g.jobs.length >= 5 && hasPlacePhoto(c, k) && subjectFree(c, 'resort_spotlight', `resort:${k}`))
    .sort((a, b) => b[1].jobs.length - a[1].jobs.length || a[0].localeCompare(b[0]))
  const pick = groups[0]
  if (!pick) return null
  const [key, g] = pick
  const info = c.resortInfo.get(key)
  const employers = new Set(g.jobs.map(j => j.companyId)).size
  const roles = pickRoles(g.jobs.filter(j => !c.blockedJobs.has(`job:${j.id}`)), 4)
  const items = [
    { label: 'Roles open now', value: String(g.jobs.length) },
    { label: 'Employers hiring', value: String(employers) },
  ]
  const top = topLabels(g.jobs, 3)
  if (top.length) items.push({ label: 'Most wanted', value: top.join(', ') })
  const housing = g.jobs.filter(j => j.housing).length
  if (housing) items.push({ label: 'With housing', value: plural(housing, 'role') })
  if (info?.opensOn) items.push({ label: new Date(info.opensOn).getTime() > now.getTime() ? 'Season opens' : 'Season opened', value: dayMonthYear(info.opensOn) })
  const slides: Slide[] = [
    { type: 'cover', eyebrow: 'Resort spotlight', title: g.name, subtitle: g.country, photo: info?.photo ?? null },
    { type: 'facts', title: `Working a season in ${g.name}`, items },
    ...roles.map(j => roleSlide(j, now)),
    { type: 'cta', title: `Find your season in ${g.name}`, subtitle: 'Every live role, one place.', urlLabel: urlLabel('/jobs') },
  ]
  return finish('resort_spotlight', c, {
    dedupeKey: `resort_spotlight:${key}:${isoDay(now)}`,
    subject: { resort: g.name, country: g.country, live_jobs: g.jobs.length, employers },
    featureKeys: [`resort:${key}`, ...roles.map(j => `job:${j.id}`)],
    slides: slides.slice(0, MAX_SLIDES),
    linkUrl: jobsPath({ resort: g.name }),
  }, { place: g.name, country: g.country })
}

function employerSpotlight(c: Ctx): PostDraft | null {
  const { now } = c.input
  const by = new Map<string, JobRow[]>()
  for (const j of c.live) by.set(j.companyId, [...(by.get(j.companyId) ?? []), j])
  const cands = [...by.entries()]
    .filter(([id, jobs]) => jobs.length >= 3 && !!jobs[0].logo && subjectFree(c, 'employer_spotlight', `employer:${id}`))
    .sort((a, b) => Number(b[1][0].companyHasAccount) - Number(a[1][0].companyHasAccount) || b[1].length - a[1].length || a[0].localeCompare(b[0]))
  const pick = cands[0]
  if (!pick) return null
  const [id, jobs] = pick
  const first = jobs[0]
  const places = [...new Set(jobs.map(j => j.resort).filter((x): x is string => !!x))]
  const roles = pickRoles(jobs.filter(j => !c.blockedJobs.has(`job:${j.id}`)), MAX_SLIDES - 2, Infinity)
  const placeLine = places.length === 0 ? first.country : places.length <= 3 ? places.join(', ') : `${places.slice(0, 2).join(', ')} and ${places.length - 2} more`
  const slides: Slide[] = [
    { type: 'cover', eyebrow: 'Hiring now', title: first.company.trim(), subtitle: `${plural(jobs.length, 'role')} open${placeLine ? ` · ${placeLine}` : ''}`, logo: first.logo },
    ...roles.map(j => roleSlide(j, now)),
    { type: 'cta', title: `Every role at ${first.company.trim()}`, subtitle: 'Read about them and apply on SZN.', urlLabel: urlLabel('/companies') },
  ]
  return finish('employer_spotlight', c, {
    dedupeKey: `employer_spotlight:${id}:${isoDay(now)}`,
    subject: { company_id: id, company: first.company.trim(), live_jobs: jobs.length },
    featureKeys: [`employer:${id}`, ...roles.map(j => `job:${j.id}`)],
    slides,
    linkUrl: companyPath(id),
  })
}

function countdown(c: Ctx): PostDraft | null {
  const { now } = c.input
  const live = groupByResort(c.live)
  const cands = c.input.resorts
    .filter(r => r.opensOn)
    .map(r => ({ r, days: Math.ceil((new Date(`${r.opensOn!.slice(0, 10)}T00:00:00Z`).getTime() - now.getTime()) / DAY), key: resortKey(r.name) }))
    .filter(x => x.days >= 3 && x.days <= 30 && (live.get(x.key)?.jobs.length ?? 0) > 0 && subjectFree(c, 'countdown', `resort:${x.key}`))
    .sort((a, b) => a.days - b.days || a.key.localeCompare(b.key))
  const pick = cands[0]
  if (!pick) return null
  const n = live.get(pick.key)!.jobs.length
  const slides: Slide[] = [
    { type: 'countdown', days: pick.days, title: `${plural(pick.days, 'day')} until ${pick.r.name} opens`, subtitle: `Lifts open ${dayMonthYear(pick.r.opensOn!)}`, photo: pick.r.photo },
    { type: 'cta', title: `${plural(n, 'role')} still open in ${pick.r.name}`, subtitle: 'Get there for opening day.', urlLabel: urlLabel('/jobs') },
  ]
  return finish('countdown', c, {
    dedupeKey: `countdown:${pick.key}:${isoDay(now)}`,
    subject: { resort: pick.r.name, days: pick.days, opens_on: pick.r.opensOn, live_jobs: n },
    featureKeys: [`resort:${pick.key}`],
    slides,
    linkUrl: jobsPath({ resort: pick.r.name }),
  }, { place: pick.r.name, country: pick.r.country ?? live.get(pick.key)!.country, seasonDate: pick.r.opensOn })
}

function tip(c: Ctx): PostDraft | null {
  const { now } = c.input
  const g = c.input.guides.find(x => x.faq.length >= 2 && subjectFree(c, 'tip', `guide:${x.slug}`))
  if (!g) return null
  const faq = g.faq.slice(0, MAX_SLIDES - 2)
  const slides: Slide[] = [
    { type: 'cover', eyebrow: g.category, title: g.title, subtitle: clip(g.dek, 160) },
    ...faq.map((f, i) => ({ type: 'tip' as const, n: i + 1, q: f.q, a: clip(f.a, 300) })),
    { type: 'cta', title: 'Read the full guide', subtitle: 'Free on SZN.', urlLabel: urlLabel(guidePath(g.slug)) },
  ]
  return finish('tip', c, {
    dedupeKey: `tip:${g.slug}:${isoDay(now)}`,
    subject: { guide: g.slug, title: g.title },
    featureKeys: [`guide:${g.slug}`],
    slides,
    linkUrl: guidePath(g.slug),
  })
}

// ------------------------------------------------------------------ multi-place formats (31 Dec 2026)

/** Fewest roles, and places, for a region / category / perk post. */
export const MIN_MULTI = 4
export const MIN_MULTI_PLACES = 2

/** "Niseko, Hakuba and Rusutsu" (three at most, most roles first). */
function placesText(jobs: JobRow[], max = 3): { list: string[]; text: string; count: number } {
  const m = new Map<string, { name: string; n: number }>()
  for (const j of jobs) {
    if (!j.resort?.trim()) continue
    const k = resortKey(j.resort)
    const e = m.get(k) ?? { name: j.resort.trim(), n: 0 }
    e.n++
    m.set(k, e)
  }
  const list = [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map(e => e.name)
  const shown = list.slice(0, max)
  const text = shown.length <= 1 ? shown.join('') : list.length > max ? `${shown.join(', ')} and more` : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
  return { list, text, count: list.length }
}

/** The cover's place: the busiest one among the roles shown that no recent post was about, else the one featured longest ago. */
function coverPlace(c: Ctx, roles: JobRow[]): JobRow | null {
  const { list } = placesText(roles, 99)
  const age = (p: string) => c.recentTopics.get(`resort:${resortKey(p)}`) ?? -Infinity
  const pick = list.find(p => !c.recentTopics.has(`resort:${resortKey(p)}`)) ?? [...list].sort((a, b) => age(a) - age(b))[0]
  return roles.find(r => r.resort?.trim() === pick) ?? null
}

type MultiSpec = {
  kind: 'region_drop' | 'category_drop' | 'perk_drop'
  key: string
  eyebrow: string
  title: string
  jobs: JobRow[]
  subject: Record<string, string | number | null>
  link: string
  ctaTitle: string
}

/** True when the catalogue has a photo of the place for the season (or any season). */
function hasSeasonPhoto(c: Ctx, place: string | null, season: 'winter' | 'summer'): boolean {
  if (!place) return false
  const list = c.input.photos?.byPlace.get(resortKey(place))
  if (!c.input.photos) return !!c.resortInfo.get(resortKey(place))?.photo
  return !!list?.some(p => p.season === season || p.season === 'any')
}

function multiDraft(c: Ctx, m: MultiSpec): PostDraft | null {
  const { now } = c.input
  // One season per post ("this winter" means it), and, when there are enough, only places we have a true photo of.
  const season = seasonOfJobs(m.jobs, now)
  const inSeason = m.jobs.filter(j => !j.season || j.season === 'year_round' || j.season.startsWith(season))
  const pictured = inSeason.filter(j => hasSeasonPhoto(c, j.resort, season))
  const pool = pictured.length >= 3 && placesText(pictured).count >= MIN_MULTI_PLACES ? pictured : inSeason
  m = { ...m, jobs: pool }
  const picked = pickRoles(m.jobs, MAX_SLIDES - 2, 2, 2)
  const places = placesText(picked)
  if (picked.length < 3 || places.count < MIN_MULTI_PLACES) return null
  const cover = coverPlace(c, picked)
  const coverKey = cover?.resort ? resortKey(cover.resort) : null
  const roles = interleave(picked, coverKey)
  const info = coverKey ? c.resortInfo.get(coverKey) : undefined
  const all = placesText(m.jobs)
  // Name the places the slides show; "and more" when the roles behind the post reach further.
  const shown = placesText(roles)
  const where = all.count > shown.count && !shown.text.endsWith('and more') ? `${shown.list.slice(0, 3).join(', ')} and more` : shown.text
  const slides: Slide[] = [
    { type: 'cover', eyebrow: m.eyebrow, title: m.title, subtitle: where, photo: info?.photo ?? null },
    ...roles.map(j => roleSlide(j, now)),
    { type: 'cta', title: m.ctaTitle, subtitle: 'Apply on SZN.', urlLabel: urlLabel('/jobs') },
  ]
  return finish(m.kind, c, {
    dedupeKey: `${m.kind}:${m.key.replace(/^[a-z]+:/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}:${isoDay(now)}`,
    subject: { ...m.subject, jobs: m.jobs.length, places: all.count, places_text: where },
    featureKeys: [m.key, ...(coverKey ? [`place:${coverKey}`] : []), ...roles.map(j => `job:${j.id}`)],
    slides,
    linkUrl: m.link,
  }, { place: cover?.resort ?? null, country: cover?.country ?? null })
}

/**
 * Orders a multi-place post's roles so the same place never sits on two
 * slides in a row (nor right after the cover showing it): the photo picker
 * won't put one photo on adjacent slides, so a place with one photo would
 * otherwise lose it on the second slide.
 */
export function interleave(roles: JobRow[], coverKey: string | null): JobRow[] {
  const groups = new Map<string, JobRow[]>()
  for (const r of roles) {
    const k = resortKey(r.resort ?? '')
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  const out: JobRow[] = []
  let prev = coverKey
  while (out.length < roles.length) {
    // The place with most roles left that isn't the previous slide's.
    const next = [...groups.entries()].filter(([k, g]) => g.length && k !== prev).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0]
      ?? [...groups.entries()].find(([, g]) => g.length)!
    out.push(next[1].shift()!)
    prev = next[0]
  }
  return out
}

function jobsLink(params: [string, string][]): string {
  const q = new URLSearchParams(params)
  const s = q.toString()
  return `/jobs${s ? `?${s}` : ''}`
}

/** New roles across a region or country ("Japan this winter", "New kitchen jobs across the Alps"). */
function regionDrop(c: Ctx): PostDraft | null {
  const { now, newSince } = c.input
  const usable = c.live.filter(j => !c.blockedJobs.has(`job:${j.id}`))
  const fresh = usable.filter(j => new Date(j.createdAt).getTime() >= newSince.getTime())
  const group = (jobs: JobRow[]) => {
    const m = new Map<string, { key: string; label: string; countries: string[]; jobs: JobRow[]; region: string | null }>()
    for (const j of jobs) {
      if (!j.country) continue
      const r = regionOf(j.country, j.world)
      const key = r ? r.key : `country-${resortKey(j.country).replace(/\s+/g, '-')}`
      const g = m.get(key) ?? { key, label: r ? r.label : j.country, countries: r ? r.filter.country : [j.country], jobs: [], region: r?.key ?? null }
      g.jobs.push(j)
      m.set(key, g)
    }
    return [...m.values()]
      .filter(g => g.jobs.length >= MIN_MULTI && placesText(g.jobs).count >= MIN_MULTI_PLACES && subjectFree(c, 'region_drop', `region:${g.key}`))
      .sort((a, b) => b.jobs.length - a.jobs.length || a.key.localeCompare(b.key))
  }
  const groups = group(fresh).length ? group(fresh) : group(usable)
  for (const g of groups) {
    const season = seasonOfJobs(g.jobs, now)
    // One kind of job dominating the region: "New kitchen jobs across the Alps".
    const cats = topLabels(g.jobs, 1)
    const catJobs = cats[0] ? g.jobs.filter(j => j.category === cats[0]) : []
    const byCat = catJobs.length >= MIN_MULTI && placesText(catJobs).count >= MIN_MULTI_PLACES && !c.recentTopics.has(`category:${cats[0]}`)
    const jobs = byCat ? catJobs : g.jobs
    const label = byCat ? categoryLabel(cats[0]) : null
    const d = multiDraft(c, {
      kind: 'region_drop',
      key: `region:${g.key}`,
      eyebrow: fresh.includes(jobs[0]) ? 'New this week' : `This ${season}`,
      title: label ? `New ${label.toLowerCase()} jobs across ${g.label}` : `${cap(g.label)} this ${season}`,
      jobs,
      subject: { region: g.region, region_key: g.key, region_label: g.label, country: g.countries.length === 1 ? g.countries[0] : null, new_jobs: jobs.length, category: byCat ? cats[0] : null, category_label: label },
      link: jobsLink([...g.countries.map(x => ['country', x] as [string, string]), ...(byCat && catJobs[0].categoryId ? [['category', catJobs[0].categoryId!] as [string, string]] : [])]),
      ctaTitle: `Every role in ${g.label}`,
    })
    if (d) return d
  }
  return null
}

/** One kind of job across several places ("Kitchen roles with housing", "Lift ops jobs"). */
function categoryDrop(c: Ctx): PostDraft | null {
  const { now } = c.input
  const usable = c.live.filter(j => !c.blockedJobs.has(`job:${j.id}`) && j.category)
  const by = new Map<string, JobRow[]>()
  for (const j of usable) by.set(j.category!, [...(by.get(j.category!) ?? []), j])
  const cands = [...by.entries()]
    .filter(([cat, jobs]) => jobs.length >= MIN_MULTI && placesText(jobs).count >= 3 && subjectFree(c, 'category_drop', `category:${cat}`))
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  for (const [cat, jobs] of cands) {
    const label = categoryLabel(cat)
    const housing = jobs.filter(j => j.housing)
    const withHousing = housing.length >= MIN_MULTI && placesText(housing).count >= 3
    const use = withHousing ? housing : jobs
    const headline = withHousing ? `${label} roles with housing` : `${label} jobs, hiring now`
    const id = use.find(j => j.categoryId)?.categoryId
    const d = multiDraft(c, {
      kind: 'category_drop',
      key: `category:${cat}`,
      eyebrow: `This ${seasonOfJobs(use, now)}`,
      title: headline,
      jobs: use,
      subject: { category: cat, label, headline, housing: withHousing ? 1 : 0 },
      link: jobsLink([...(id ? [['category', id] as [string, string]] : []), ...(withHousing ? [['perk', 'accommodation'] as [string, string]] : [])]),
      ctaTitle: `Every ${label.toLowerCase()} role`,
    })
    if (d) return d
  }
  return null
}

const hasPerk = (j: JobRow, k: SocialPerk['key']) => (k === 'housing' ? j.housing : k === 'lift_pass' ? !!j.liftPass : !!j.meals)

/** Roles that come with a perk ("Jobs with housing included", "Ski pass included"). */
function perkDrop(c: Ctx): PostDraft | null {
  const { now } = c.input
  const usable = c.live.filter(j => !c.blockedJobs.has(`job:${j.id}`))
  for (const perk of SOCIAL_PERKS) {
    if (!subjectFree(c, 'perk_drop', `perk:${perk.key}`)) continue
    const jobs = usable.filter(j => hasPerk(j, perk.key))
    if (jobs.length < MIN_MULTI || placesText(jobs).count < 3) continue
    const season = seasonOfJobs(jobs, now)
    const label = perk.key === 'lift_pass' ? (season === 'winter' ? 'a ski pass included' : 'a lift pass included') : perk.label
    const title = perk.key === 'lift_pass' ? `${season === 'winter' ? 'Ski' : 'Lift'} pass included` : `Jobs with ${perk.label}`
    const d = multiDraft(c, {
      kind: 'perk_drop',
      key: `perk:${perk.key}`,
      eyebrow: 'Perks',
      title,
      jobs,
      subject: { perk: perk.key, label },
      link: jobsLink([['perk', perk.filter]]),
      ctaTitle: `Every role with ${label}`,
    })
    if (d) return d
  }
  return null
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** The season most of these jobs are for (job_post.season), else the season at the first one's place now. */
function seasonOfJobs(jobs: JobRow[], now: Date): 'winter' | 'summer' {
  const w = jobs.filter(j => j.season?.startsWith('winter')).length
  const s = jobs.filter(j => j.season?.startsWith('summer')).length
  if (w || s) return w >= s ? 'winter' : 'summer'
  const m = now.getUTCMonth() + 1
  return m >= 11 || m <= 4 ? 'winter' : 'summer'
}
