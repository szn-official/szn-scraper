/**
 * Email domain vs company website, for auto-claiming a scraped company
 * (George, 28 Dec 2026): someone who posts a job from a work address whose
 * domain matches a scraped company's website takes that company over at once;
 * free-mail addresses (gmail.com, hotmail.co.uk, ...) never do.
 */

const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'aim.com',
  'proton.me', 'protonmail.com', 'pm.me', 'tutanota.com', 'tuta.io', 'hey.com', 'fastmail.com', 'fastmail.fm',
  'mail.com', 'email.com', 'gmx.com', 'gmx.net', 'gmx.de', 'gmx.at', 'gmx.ch', 'gmx.fr', 'web.de', 't-online.de', 'freenet.de',
  'yandex.com', 'yandex.ru', 'mail.ru', 'zoho.com', 'zohomail.com', 'qq.com', '163.com', '126.com',
  'orange.fr', 'wanadoo.fr', 'free.fr', 'laposte.net', 'sfr.fr', 'neuf.fr', 'bbox.fr',
  'libero.it', 'virgilio.it', 'tiscali.it', 'alice.it', 'tin.it', 'bluewin.ch', 'hispeed.ch', 'sunrise.ch',
  'btinternet.com', 'btopenworld.com', 'sky.com', 'virginmedia.com', 'ntlworld.com', 'talktalk.net', 'blueyonder.co.uk',
  'telenet.be', 'skynet.be', 'ziggo.nl', 'kpnmail.nl', 'planet.nl', 'xs4all.nl', 'home.nl',
  'bigpond.com', 'bigpond.net.au', 'optusnet.com.au', 'xtra.co.nz', 'shaw.ca', 'rogers.com', 'sympatico.ca',
  'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'cox.net', 'charter.net', 'earthlink.net',
  'eircom.net', 'seznam.cz', 'wp.pl', 'o2.pl', 'onet.pl', 'interia.pl', 'abv.bg', 'sapo.pt', 'terra.com.br', 'uol.com.br',
])

/** Families with a domain per country: yahoo.co.uk, hotmail.fr, outlook.de, live.nl... */
const FREE_MAIL_FAMILY = /^(yahoo|ymail|rocketmail|hotmail|outlook|live|msn|windowslive|gmx|aol|icloud)\.[a-z.]+$/

export function emailDomain(email: string | null | undefined): string | null {
  const at = email?.trim().toLowerCase().lastIndexOf('@') ?? -1
  if (!email || at < 1) return null
  const d = email.trim().toLowerCase().slice(at + 1).replace(/\.+$/, '')
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null
}

export function isFreeMail(domain: string | null | undefined): boolean {
  if (!domain) return true
  const d = domain.toLowerCase()
  return FREE_MAIL.has(d) || FREE_MAIL_FAMILY.test(d)
}

/** "https://www.Example.com/jobs" -> "example.com"; null when it isn't a URL. */
export function websiteHost(url: string | null | undefined): string | null {
  if (!url?.trim()) return null
  const raw = url.trim()
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    const host = u.hostname.toLowerCase().replace(/^www\d?\./, '').replace(/\.+$/, '')
    return host.includes('.') ? host : null
  } catch {
    return null
  }
}

/** Hosts that are a platform, not the employer (job boards, ATS, social, site builders). */
const PLATFORM_HOST = /(^|\.)(facebook|instagram|linkedin|twitter|x|tiktok|youtube|linktr|indeed|glassdoor|welcometothejungle|teamtailor|lever|greenhouse|workable|recruitee|smartrecruiters|bamboohr|personio|jobvite|myworkdayjobs|workday|icims|successfactors|taleo|wix|wixsite|squarespace|wordpress|weebly|godaddysites|google|sites\.google|notion|szn|sznofficial|seasonworkers|natives|anyworkanywhere)\.[a-z.]+$/

/**
 * True when a work email domain belongs to the company's website: the same
 * host, or one is a subdomain of the other (jobs.example.com / example.com).
 */
export function domainMatches(domain: string | null | undefined, host: string | null | undefined): boolean {
  if (!domain || !host || isFreeMail(domain) || PLATFORM_HOST.test(host)) return false
  const a = domain.toLowerCase()
  const b = host.toLowerCase()
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`)
}
