import { getDomain } from 'tldts'

import { canonicalizeKnownSiteDomain, getKnownSiteDomains } from './knownSites'
import { resolveSiteRules } from './storage'
import type { NamedSchedule, ResolvedSiteRule, SiteRule } from './types'

function parseUrlCandidate(input: string): URL {
  const candidate = input.includes('://') ? input : `https://${input}`

  try {
    return new URL(candidate)
  } catch {
    throw new Error('Enter a valid website or URL.')
  }
}

export function normalizeDomainInput(input: string): string {
  const trimmed = input.trim().toLowerCase()

  if (!trimmed) {
    throw new Error('Enter a website to block.')
  }

  const parsedUrl = parseUrlCandidate(trimmed)
  const registrableDomain = getDomain(parsedUrl.hostname, {
    allowPrivateDomains: true,
  })
  const normalizedDomain = canonicalizeKnownSiteDomain(
    (registrableDomain ?? parsedUrl.hostname).toLowerCase(),
  )

  if (!normalizedDomain.includes('.')) {
    throw new Error('Enter a valid public website domain.')
  }

  return normalizedDomain
}

function domainMatches(hostname: string, domain: string): boolean {
  const normalizedHostname = hostname.toLowerCase()

  return getKnownSiteDomains(domain).some((candidateDomain) => {
    const normalizedDomain = candidateDomain.toLowerCase()

    return (
      normalizedHostname === normalizedDomain ||
      normalizedHostname.endsWith(`.${normalizedDomain}`)
    )
  })
}

export function findMatchingRule(
  rules: SiteRule[],
  schedules: NamedSchedule[],
  hostname: string,
): ResolvedSiteRule | undefined {
  return resolveSiteRules(rules, schedules)
    .filter((rule) => domainMatches(hostname, rule.domain))
    .sort((left, right) => right.domain.length - left.domain.length)[0]
}
