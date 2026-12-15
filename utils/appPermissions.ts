/**
 * All app permissions: every standing grant every site holds, to review and take back
 * (desktop's pages/Dashboard/Permissions/permissionsModel.ts, on top of utils/walletGrants).
 * Pure: filters, search, expiry, the summary line, Renew and the revoke plan, so they run in
 * tests without a wallet.
 *
 * Renew: the toolbox only renews a grant through its own prompt, and only once it has expired
 * (ensure*Permission with seekPermission finds the expired token and asks with renewal: true; an
 * unexpired one is simply accepted). Spending limits never expire, so they're never renewed.
 *
 * Revoke: spends the token in a wallet transaction, so it can't be undone. Batched per site
 * through revokePermissions, at most REVOKE_CHUNK tokens a call (desktop's chunks of 15).
 */
import type { GrantManager, GrantToken, SiteGrants, WalletGrant } from '@/utils/walletGrants'

export type PermissionFilter = 'all' | 'spending' | 'identity' | 'data' | 'expiring'
export const PERMISSION_FILTERS: readonly PermissionFilter[] = ['all', 'spending', 'identity', 'data', 'expiring']

/** A grant counts as "expiring soon" this many days ahead (an expired one counts too). */
export const SOON_DAYS = 14
const DAY_MS = 86_400_000
/** Tokens revoked in one revokePermissions call. */
export const REVOKE_CHUNK = 15

// ---------------------------------------------------------------------------
// Expiry
// ---------------------------------------------------------------------------

export type ExpiryState =
  | { state: 'never' }
  | { state: 'expired'; at: number }
  | { state: 'soon'; at: number }
  | { state: 'later'; at: number }

/** Where a grant's expiry (UNIX seconds; 0 means never, as the toolbox has it) stands at `now` (ms). */
export function expiryState(expiry: number | undefined, now: number): ExpiryState {
  const seconds = Number(expiry)
  if (!Number.isFinite(seconds) || seconds <= 0) return { state: 'never' }
  const at = seconds * 1000
  if (at < now) return { state: 'expired', at }
  if (at - now <= SOON_DAYS * DAY_MS) return { state: 'soon', at }
  return { state: 'later', at }
}

export function needsAttention(grant: Pick<WalletGrant, 'expiry'>, now: number): boolean {
  const { state } = expiryState(grant.expiry, now)
  return state === 'expired' || state === 'soon'
}

/** The toolbox can renew this grant: it has an expiry, it has passed, and it isn't a spending limit. */
export function canRenew(grant: Pick<WalletGrant, 'kind' | 'expiry'>, now: number): boolean {
  return grant.kind !== 'spending' && expiryState(grant.expiry, now).state === 'expired'
}

/** "in 12 days", "3 hours ago": the unit that reads naturally for how far away `at` is. */
export function relativeWhen(at: number, now: number, locale = 'en'): string {
  if (typeof Intl === 'undefined' || typeof Intl.RelativeTimeFormat !== 'function') {
    return new Date(at).toLocaleDateString(locale)
  }
  let format: Intl.RelativeTimeFormat
  try {
    format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  } catch {
    format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  }
  const diff = at - now
  const abs = Math.abs(diff)
  const sign = diff < 0 ? -1 : 1
  if (abs < 3_600_000) return format.format(sign * Math.max(1, Math.round(abs / 60_000)), 'minute')
  if (abs < DAY_MS) return format.format(sign * Math.round(abs / 3_600_000), 'hour')
  if (abs < 60 * DAY_MS) return format.format(sign * Math.round(abs / DAY_MS), 'day')
  if (abs < 730 * DAY_MS) return format.format(sign * Math.round(abs / (30 * DAY_MS)), 'month')
  return format.format(sign * Math.round(abs / (365 * DAY_MS)), 'year')
}

// ---------------------------------------------------------------------------
// Filters, search, summary
// ---------------------------------------------------------------------------

export function matchesFilter(grant: Pick<WalletGrant, 'kind' | 'expiry'>, filter: PermissionFilter, now: number): boolean {
  switch (filter) {
    case 'spending':
      return grant.kind === 'spending'
    case 'identity':
      return grant.kind === 'certificate'
    case 'data':
      return grant.kind === 'protocol' || grant.kind === 'basket'
    case 'expiring':
      return needsAttention(grant, now)
    default:
      return true
  }
}

/** The raw words a grant can be found by: protocol, basket, certificate type and fields, counterparty. */
export function grantSearchText(token: GrantToken): string {
  return [token.protocol, token.basketName, token.certType, ...(token.certFields ?? []), token.counterparty]
    .filter(Boolean)
    .join(' ')
}

/** Every word typed must appear in the site, the raw IDs, or the grant's words as shown (`words`). */
export function matchesSearch(host: string, grant: Pick<WalletGrant, 'token'>, query: string, words = ''): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const haystack = `${host} ${grantSearchText(grant.token)} ${words}`.toLowerCase()
  return terms.every(term => haystack.includes(term))
}

export function countByFilter(sites: SiteGrants[], now: number): Record<PermissionFilter, number> {
  const counts = { all: 0, spending: 0, identity: 0, data: 0, expiring: 0 } as Record<PermissionFilter, number>
  for (const site of sites)
    for (const grant of site.grants)
      for (const filter of PERMISSION_FILTERS) if (matchesFilter(grant, filter, now)) counts[filter] += 1
  return counts
}

/** The sites with only the grants that pass the filter and search; sites left empty are dropped. */
export function filterSites(
  sites: SiteGrants[],
  filter: PermissionFilter,
  query: string,
  now: number,
  wordsOf: (grant: WalletGrant) => string = () => ''
): SiteGrants[] {
  return sites
    .map(site => ({
      ...site,
      grants: site.grants.filter(
        grant => matchesFilter(grant, filter, now) && matchesSearch(site.displayHost, grant, query, wordsOf(grant))
      )
    }))
    .filter(site => site.grants.length > 0)
}

export interface PermissionSummary {
  permissions: number
  apps: number
  /** expired or expiring within SOON_DAYS */
  expiringSoon: number
}

export function summarize(sites: SiteGrants[], now: number): PermissionSummary {
  let permissions = 0
  let expiringSoon = 0
  for (const site of sites) {
    permissions += site.grants.length
    expiringSoon += site.grants.filter(grant => needsAttention(grant, now)).length
  }
  return { permissions, apps: sites.filter(site => site.grants.length > 0).length, expiringSoon }
}

// ---------------------------------------------------------------------------
// Renew
// ---------------------------------------------------------------------------

/** The part of WalletPermissionsManager Renew uses: its own approval path. */
export interface RenewManager {
  ensureProtocolPermission(args: any): Promise<boolean>
  ensureBasketAccess(args: any): Promise<boolean>
  ensureCertificateAccess(args: any): Promise<boolean>
}

/**
 * Asks the toolbox to renew an expired grant, through the usual approval prompt (as the app
 * would). Resolves true when renewed; throws when refused (ERR_PERMISSION_DENIED) or failed.
 */
export async function renewGrant(pm: RenewManager, grant: WalletGrant, reason: string): Promise<boolean> {
  const token = grant.token
  switch (grant.kind) {
    case 'protocol':
      return pm.ensureProtocolPermission({
        originator: token.originator,
        privileged: !!token.privileged,
        protocolID: [Number(token.securityLevel) || 0, token.protocol],
        counterparty: token.counterparty || 'self',
        reason,
        seekPermission: true,
        usageType: 'generic'
      })
    case 'basket':
      // No usage type: one the settings exempt would pass without asking, and without renewing.
      return pm.ensureBasketAccess({
        originator: token.originator,
        basket: token.basketName,
        reason,
        seekPermission: true,
        usageType: undefined
      })
    case 'certificate':
      return pm.ensureCertificateAccess({
        originator: token.originator,
        privileged: !!token.privileged,
        verifier: token.verifier,
        certType: token.certType,
        fields: token.certFields ?? [],
        reason,
        seekPermission: true,
        usageType: undefined
      })
    default:
      return false
  }
}

/** A refusal from the prompt, as opposed to a failure. */
export const isDenied = (error: unknown): boolean =>
  /denied/i.test(String((error as Error)?.message ?? error)) ||
  (error as { code?: string })?.code === 'ERR_PERMISSION_DENIED'

// ---------------------------------------------------------------------------
// Revoking
// ---------------------------------------------------------------------------

export interface RevokePlan {
  /** one or more batches per site, in the order given, each at most REVOKE_CHUNK grants */
  batches: { host: string; grants: WalletGrant[] }[]
  total: number
}

/** The chosen grants as batches per site (each batch one revokePermissions call). */
export function planRevoke(chosen: { host: string; grant: WalletGrant }[], chunk = REVOKE_CHUNK): RevokePlan {
  const byHost = new Map<string, WalletGrant[]>()
  const seen = new Set<string>()
  for (const { host, grant } of chosen) {
    if (seen.has(grant.id)) continue
    seen.add(grant.id)
    byHost.set(host, [...(byHost.get(host) ?? []), grant])
  }
  const batches: RevokePlan['batches'] = []
  for (const [host, grants] of byHost) {
    for (let i = 0; i < grants.length; i += chunk) batches.push({ host, grants: grants.slice(i, i + chunk) })
  }
  return { batches, total: seen.size }
}

export interface RevokeResult {
  /** grant ids revoked */
  revoked: Set<string>
  /** grants still in place */
  failed: WalletGrant[]
  error?: unknown
}

const outpoint = (token: Pick<GrantToken, 'txid' | 'outputIndex'>) => `${token.txid}.${token.outputIndex}`

/**
 * Revokes the plan, batch by batch. Best effort, never throws: what failed stays listed.
 * Progress counts grants finished (revoked or not).
 */
export async function revokePlan(
  pm: Pick<GrantManager, 'revokePermission' | 'revokePermissions'>,
  plan: RevokePlan,
  onProgress?: (finished: number, total: number) => void
): Promise<RevokeResult> {
  const revoked = new Set<string>()
  let error: unknown
  let finished = 0
  for (const batch of plan.batches) {
    const tokens = batch.grants.map(grant => grant.token)
    if (typeof pm.revokePermissions === 'function') {
      try {
        for (const token of (await pm.revokePermissions(tokens)) ?? []) revoked.add(outpoint(token))
      } catch (problem) {
        error ??= problem
      }
      finished += tokens.length
      onProgress?.(finished, plan.total)
    } else {
      for (const token of tokens) {
        try {
          await pm.revokePermission(token)
          revoked.add(outpoint(token))
        } catch (problem) {
          error ??= problem
        }
        finished += 1
        onProgress?.(finished, plan.total)
      }
    }
  }
  const failed = plan.batches.flatMap(batch => batch.grants).filter(grant => !revoked.has(grant.id))
  return { revoked, failed, error: failed.length ? error : undefined }
}

// ---------------------------------------------------------------------------
// The check-up's two rows (desktop's settingsHub reviewApps)
// ---------------------------------------------------------------------------

/** An app counts as unused after this many days without a request or a visit. */
export const STALE_DAYS = 90

export interface AppsReview {
  /** sites with a spending limit that haven't been used for three months */
  staleSpending: number
  /** sites that can see your identity certificates */
  identity: number
}

export function reviewApps(
  sites: SiteGrants[],
  lastUsed: (host: string) => number | undefined,
  now = Date.now()
): AppsReview {
  let staleSpending = 0
  let identity = 0
  for (const site of sites) {
    if (site.grants.some(g => g.kind === 'spending')) {
      const used = lastUsed(site.host)
      if (!used || now - used > STALE_DAYS * DAY_MS) staleSpending++
    }
    if (site.grants.some(g => g.kind === 'certificate')) identity++
  }
  return { staleSpending, identity }
}

/**
 * When each site was last used, by host (utils/walletGrants siteKey): its newest request in the
 * request log or its newest visit in the browser's history, whichever is later.
 */
export function lastUsedIndex(
  requests: readonly { origin: string; at: number }[],
  visits: readonly { url: string; timestamp: number }[],
  keyOf: (originOrUrl: string) => string
): Map<string, number> {
  const index = new Map<string, number>()
  const note = (key: string, at: number) => {
    if (!key || !Number.isFinite(at)) return
    if (at > (index.get(key) ?? 0)) index.set(key, at)
  }
  for (const r of requests) note(keyOf(r.origin), r.at)
  for (const v of visits) note(keyOf(v.url), v.timestamp)
  return index
}
