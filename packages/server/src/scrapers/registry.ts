import type { AdapterContext, RawPosting, ScraperInfo, ScraperPlugin } from './types.js'
import { SOURCES, type SourceConfig } from './sources.js'
import { fetchWorkdaySites } from './adapters/workday.js'
import {
  fetchBamboo, fetchPinpoint, fetchSmartRecruiters, fetchSuccessFactorsFeed, fetchTeamtailor,
} from './adapters/feeds.js'
import { BELLEVILLE_LIST, DAYFORCE_HOST, adpJobUrl, fetchAdp, fetchClearCompany, fetchDayforce, fetchTaleoTbe, fetchBreezy, fetchGreenhouse, fetchBelleville, fetchCvManager, fetchManatal, fetchPersonio, fetchRecruitee, fetchWorkable } from './adapters/ats.js'
import { fetchPages } from './adapters/pages.js'

function sourceUrlOf(c: SourceConfig): string {
  switch (c.kind) {
    case 'workday': return c.careersUrl
    case 'teamtailor': return `https://${c.host}/jobs`
    case 'smartrecruiters': return `https://careers.smartrecruiters.com/${c.companyId}`
    case 'pinpoint': return c.subdomain.includes('.') ? `https://${c.subdomain}` : `https://${c.subdomain}.pinpointhq.com`
    case 'bamboohr': return `https://${c.subdomain}.bamboohr.com/careers`
    case 'successfactors-feed': return c.careersUrl
    case 'personio': return `https://${c.subdomain}.jobs.personio.${c.tld ?? 'de'}`
    case 'recruitee': return `https://${c.subdomain}.recruitee.com`
    case 'workable': return `https://apply.workable.com/${c.account}`
    case 'breezy': return `https://${c.subdomain}.breezy.hr`
    case 'manatal': return `https://www.careers-page.com/${c.slug}`
    case 'adp': return adpJobUrl(c.cid, '').replace(/&jobId=&/, '&')
    case 'pages': return c.careersUrl
    case 'greenhouse': return `https://job-boards.greenhouse.io/${c.boards[0]}`
    case 'cvmanager': return c.careersUrl
    case 'belleville': return BELLEVILLE_LIST
    case 'taleo-tbe': return `https://${c.host}/${c.path}/ats/careers/v2/searchResults?org=${c.org}&cws=${c.cws}`
    case 'dayforce': return `${DAYFORCE_HOST}/${c.culture ?? 'en-US'}/${c.namespace}/${c.boards[0]}`
    case 'clearcompany': return `https://apply.clearcompany.com/${c.slug}`
  }
}

/**
 * job_post.source_site value, unique per source (expiry is scoped to it): the
 * careers host, plus the company slug on ATSes that serve every company from
 * one host. Aspen keeps its original bare host so its rows stay matched.
 */
function sourceSiteOf(c: SourceConfig): string {
  if (c.sourceSite) return c.sourceSite
  const host = new URL(sourceUrlOf(c)).host
  switch (c.kind) {
    case 'smartrecruiters': return `${host}/${c.companyId}`.slice(0, 100)
    case 'workable': return `${host}/${c.account}`.slice(0, 100)
    case 'manatal': return `${host}/${c.slug}`.slice(0, 100)
    case 'adp': return `${host}/${c.cid}`.slice(0, 100)
    case 'greenhouse': return `${host}/${c.boards[0]}`.slice(0, 100)
    case 'cvmanager': return `cvmanager.ch/${c.companyId}`.slice(0, 100)
    case 'taleo-tbe': return `${host}/${c.org}`.slice(0, 100)
    case 'dayforce': return `${host}/${c.namespace}`.slice(0, 100)
    case 'clearcompany': return `${host}/${c.slug}`.slice(0, 100)
    default: return host
  }
}

function buildPlugin(c: SourceConfig): ScraperPlugin {
  const fetchPostings = (ctx: AdapterContext): Promise<RawPosting[]> => {
    const own = c.detailBudget ?? 40
    // ctx.detailBudget < 0 means "use each source's own budget"; otherwise it caps it
    const scoped = { ...ctx, detailBudget: ctx.detailBudget >= 0 ? Math.min(ctx.detailBudget, own) : own }
    switch (c.kind) {
      case 'workday':
        return fetchWorkdaySites(c.sites.map(s => ({ ...s, company: s.company ?? c.company })), scoped, { careerSite: c.careerSite })
      case 'teamtailor': return fetchTeamtailor(c.host, c.company, scoped)
      case 'smartrecruiters': return fetchSmartRecruiters(c.companyId, c.company, scoped, c.query)
      case 'pinpoint': return fetchPinpoint(c.subdomain, c.company, scoped)
      case 'bamboohr': return fetchBamboo(c.subdomain, c.company, scoped)
      case 'successfactors-feed': return fetchSuccessFactorsFeed(c.feedUrl, c.company, scoped)
      case 'personio': return fetchPersonio(c.subdomain, c.tld ?? 'de', c.company, scoped)
      case 'recruitee': return fetchRecruitee(c.subdomain, c.company, scoped)
      case 'workable': return fetchWorkable(c.account, c.company, scoped)
      case 'breezy': return fetchBreezy(c.subdomain, c.company, scoped)
      case 'manatal': return fetchManatal(c.slug, c.company, scoped)
      case 'adp': return fetchAdp(c.cid, c.company, scoped, c.ccId, c.lang)
      case 'pages': return fetchPages(c, c.company, scoped)
      case 'greenhouse': return fetchGreenhouse(c.boards, c.company, scoped)
      case 'cvmanager': return fetchCvManager(c.companyId, c.company, scoped, { seasonalOnly: c.seasonalOnly })
      case 'belleville': return fetchBelleville(c.company, scoped)
      case 'taleo-tbe': return fetchTaleoTbe(c.host, c.path, c.org, c.cws, c.company, scoped)
      case 'dayforce': return fetchDayforce(c.namespace, c.boards, c.culture ?? 'en-US', c.company, scoped)
      case 'clearcompany': return fetchClearCompany(c.siteId, c.slug, c.company, scoped)
    }
  }
  return {
    id: c.id,
    displayName: c.displayName,
    sourceUrl: sourceUrlOf(c),
    kind: c.kind,
    scope: c.scope,
    sourceSite: sourceSiteOf(c),
    defaultCompany: c.company,
    companyWebsite: c.website,
    excludeLocation: c.excludeLocation ? new RegExp(c.excludeLocation, 'i') : undefined,
    defaultResort: c.defaultResort,
    defaultCountry: c.defaultCountry,
    preferTitleResort: c.preferTitleResort,
    requireRole: c.requireRole,
    expireWhenEmpty: c.expireWhenEmpty,
    companyProfileId: c.companyProfileId,
    departmentPattern: c.departmentPattern ? new RegExp(c.departmentPattern, 'i') : undefined,
    excludeDepartment: c.excludeDepartment ? new RegExp(c.excludeDepartment, 'i') : undefined,
    titlePattern: c.titlePattern ? new RegExp(c.titlePattern, 'i') : undefined,
    excludeTitle: c.excludeTitle ? new RegExp(c.excludeTitle, 'i') : undefined,
    locationPattern: c.locationPattern ? new RegExp(c.locationPattern, 'i') : undefined,
    world: c.world,
    season: c.season,
    seasonMonths: c.months,
    fetchPostings,
  }
}

const ALL_SCRAPERS: ScraperPlugin[] = SOURCES.filter(s => s.enabled !== false).map(buildPlugin)
const scraperMap = new Map(ALL_SCRAPERS.map(s => [s.id, s]))

export function getAllScrapers(): ScraperPlugin[] {
  return ALL_SCRAPERS
}

export function getScraperById(id: string): ScraperPlugin | undefined {
  return scraperMap.get(id)
}

export function listScraperInfo(): ScraperInfo[] {
  return ALL_SCRAPERS.map(s => ({ id: s.id, displayName: s.displayName, sourceUrl: s.sourceUrl, kind: s.kind }))
}
