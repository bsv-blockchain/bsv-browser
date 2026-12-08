/**
 * Standing wallet grants, by site: what a site was allowed "Always for this
 * site" in the permission sheet, and keeps until it expires or is revoked.
 *
 * The wallet's permissions manager keeps each grant as a permission token in
 * one of four admin baskets (protocol, basket, certificate, spending). This
 * reads all four through the manager's own list calls, which decrypt each
 * token, groups them by site and labels them. Settings → Security checkup →
 * Sites with wallet access, and Site settings, show and revoke them.
 *
 * The manager is taken as a narrow interface so tests can hand in fakes.
 */
import { normalizeHost } from '@/utils/lookalike'

export type GrantKind = 'protocol' | 'basket' | 'certificate' | 'spending'

/**
 * The admin baskets holding each kind of permission token (the manager's
 * BASKET_MAP). Each token is tagged "originator <host>", which lets
 * utils/siteSecurity.ts tell which sites hold any grant without decrypting.
 */
export const PERMISSION_BASKETS: Record<GrantKind, string> = {
  protocol: 'admin protocol-permission',
  basket: 'admin basket-access',
  certificate: 'admin certificate-access',
  spending: 'admin spending-authorization'
}

/** The fields of the manager's PermissionToken this reads. */
export interface GrantToken {
  txid: string
  outputIndex: number
  originator: string
  rawOriginator?: string
  /** UNIX seconds; 0 or missing means it never expires. */
  expiry: number
  privileged?: boolean
  protocol?: string
  securityLevel?: number
  counterparty?: string
  basketName?: string
  certType?: string
  certFields?: string[]
  verifier?: string
  authorizedAmount?: number
}

/** The part of WalletPermissionsManager this uses. */
export interface GrantManager {
  listProtocolPermissions(params?: { originator?: string }): Promise<GrantToken[]>
  listBasketAccess(params?: { originator?: string }): Promise<GrantToken[]>
  listCertificateAccess(params?: { originator?: string }): Promise<GrantToken[]>
  listSpendingAuthorizations(params: { originator?: string }): Promise<GrantToken[]>
  querySpentSince(token: GrantToken): Promise<number>
  revokePermission(token: GrantToken): Promise<void>
  revokePermissions(tokens: GrantToken[]): Promise<GrantToken[]>
}

export interface WalletGrant {
  kind: GrantKind
  /** txid.outputIndex: unique per grant. */
  id: string
  /** Seconds; 0 means never. */
  expiry: number
  /** For spending grants: satoshis spent this calendar month, when read. */
  spent?: number
  /** What revoking needs. */
  token: GrantToken
}

export interface SiteGrants {
  /** Normalised host, the grouping key (www. and ports folded). */
  host: string
  /** The host as the site's grants name it. */
  displayHost: string
  grants: WalletGrant[]
  /** The largest monthly spending limit the site holds, if any. */
  spendingLimit?: number
}

export type Translate = (key: string, options?: Record<string, unknown>) => string

/** BRC-29's protocol name: payments. */
const BRC29_PROTOCOL_NAME = '3241645161d8'

const KIND_ORDER: GrantKind[] = ['spending', 'protocol', 'basket', 'certificate']

export function grantId(token: GrantToken): string {
  return `${token.txid}.${token.outputIndex}`
}

/** The grouping key for an originator. */
export function siteKey(originator: string): string {
  return normalizeHost(originator)
}

/**
 * Groups tokens by site. Sites come out alphabetically; within a site,
 * spending first, then protocols, baskets and certificates. A token seen twice
 * (same outpoint) is kept once.
 */
export function groupGrants(tokens: { kind: GrantKind; token: GrantToken }[]): SiteGrants[] {
  const sites = new Map<string, SiteGrants>()
  const seen = new Set<string>()
  for (const { kind, token } of tokens) {
    const id = grantId(token)
    if (seen.has(id)) continue
    const host = siteKey(token.originator || token.rawOriginator || '')
    if (!host) continue
    seen.add(id)
    let site = sites.get(host)
    if (!site) {
      site = { host, displayHost: (token.originator || host).toLowerCase(), grants: [] }
      sites.set(host, site)
    }
    site.grants.push({ kind, id, expiry: kind === 'spending' ? 0 : Number(token.expiry) || 0, token })
    if (kind === 'spending' && typeof token.authorizedAmount === 'number') {
      site.spendingLimit = Math.max(site.spendingLimit ?? 0, token.authorizedAmount)
    }
  }
  for (const site of sites.values()) {
    site.grants.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  }
  return [...sites.values()].sort((a, b) => a.host.localeCompare(b.host))
}

/**
 * Every standing grant the wallet holds, by site. With `host`, only that
 * site's (matched the same way as the grouping). `withSpent` also reads what
 * each spending grant has spent this month (one listActions per grant).
 * Throws if any of the four lists can't be read: a partial answer would show
 * a site as having fewer grants than it does.
 */
export async function readWalletGrants(
  pm: GrantManager,
  opts: { host?: string; withSpent?: boolean } = {}
): Promise<SiteGrants[]> {
  const [protocol, basket, certificate, spending] = await Promise.all([
    pm.listProtocolPermissions({}),
    pm.listBasketAccess({}),
    pm.listCertificateAccess({}),
    pm.listSpendingAuthorizations({})
  ])
  let sites = groupGrants([
    ...spending.map(token => ({ kind: 'spending' as const, token })),
    ...protocol.map(token => ({ kind: 'protocol' as const, token })),
    ...basket.map(token => ({ kind: 'basket' as const, token })),
    ...certificate.map(token => ({ kind: 'certificate' as const, token }))
  ])
  if (opts.host !== undefined) {
    const key = siteKey(opts.host)
    sites = sites.filter(s => s.host === key)
  }
  if (opts.withSpent) {
    await Promise.all(
      sites.flatMap(site =>
        site.grants
          .filter(g => g.kind === 'spending')
          .map(async g => {
            try {
              g.spent = await pm.querySpentSince(g.token)
            } catch {
              // Leave it unknown rather than claim nothing was spent.
            }
          })
      )
    )
  }
  return sites
}

/** A count of sites, and whether any can spend. For the checkup row. */
export function summariseSites(sites: SiteGrants[]): { sites: number; spending: number } {
  return { sites: sites.length, spending: sites.filter(s => s.spendingLimit !== undefined).length }
}

function abbreviate(value: string): string {
  return value.length <= 13 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`
}

function counterpartyLabel(counterparty: string | undefined, t: Translate): string | undefined {
  if (!counterparty || counterparty === 'self') return t('wa_with_self')
  // 'anyone', or 1·G (the BRC-42 anyone key) in compressed form
  if (counterparty === 'anyone' || counterparty === '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798') {
    return t('wa_with_anyone')
  }
  return t('wa_with_party', { key: abbreviate(counterparty) })
}

export interface GrantLabel {
  /** Main line: the protocol, basket or certificate, or "Spending limit". */
  title: string
  /** What kind of grant, and what it covers, as short parts to join. */
  details: string[]
}

/** Plain-language label for a grant. `locale` formats amounts. */
export function describeGrant(grant: WalletGrant, t: Translate, locale?: string): GrantLabel {
  const token = grant.token
  switch (grant.kind) {
    case 'protocol': {
      const name = token.protocol ?? ''
      const title = name.toLowerCase().trim() === BRC29_PROTOCOL_NAME ? t('wa_protocol_payments') : name
      const details = [t('wa_kind_protocol'), t('wa_security_level', { level: token.securityLevel ?? 0 })]
      if (token.securityLevel === 2) {
        const party = counterpartyLabel(token.counterparty, t)
        if (party) details.push(party)
      }
      if (token.privileged) details.push(t('wa_privileged'))
      return { title, details }
    }
    case 'basket':
      return { title: token.basketName ?? '', details: [t('wa_kind_basket')] }
    case 'certificate': {
      const details = [t('wa_kind_certificate')]
      const fields = token.certFields ?? []
      if (fields.length > 0) details.push(t('wa_cert_fields', { fields: fields.join(', ') }))
      if (token.privileged) details.push(t('wa_privileged'))
      return { title: t('wa_cert_title', { type: abbreviate(token.certType ?? '') }), details }
    }
    case 'spending': {
      const amount = (token.authorizedAmount ?? 0).toLocaleString(locale)
      const details = [t('wa_spending_limit', { amount })]
      if (typeof grant.spent === 'number') {
        details.push(t('wa_spent_this_month', { amount: grant.spent.toLocaleString(locale) }))
      }
      return { title: t('wa_kind_spending'), details }
    }
  }
}

/** "Never expires", "Expires 7 Jan 2027" or "Expired 7 Jan 2026". */
export function formatExpiry(expiry: number, t: Translate, locale?: string, nowSeconds = Date.now() / 1000): string {
  if (!expiry) return t('wa_never_expires')
  const date = new Date(expiry * 1000).toLocaleDateString(locale, { dateStyle: 'medium' })
  return expiry < nowSeconds ? t('wa_expired_on', { date }) : t('wa_expires_on', { date })
}

/**
 * The manager remembers recent grant checks for a few minutes, and a revoked
 * grant would keep answering from that memory until it lapses. Both maps are
 * runtime fields of WalletPermissionsManager (private in its types); clearing
 * them only makes the next check read the tokens again.
 */
export function forgetCachedChecks(pm: GrantManager) {
  const internals = pm as unknown as { permissionCache?: Map<unknown, unknown>; recentGrants?: Map<unknown, unknown> }
  try {
    internals.permissionCache?.clear?.()
    internals.recentGrants?.clear?.()
  } catch {}
}

/** Revokes one grant. Throws on failure. */
export async function revokeGrant(pm: GrantManager, grant: WalletGrant): Promise<void> {
  await pm.revokePermission(grant.token)
  forgetCachedChecks(pm)
}

/** Revokes several grants, best effort. Returns how many were revoked. */
export async function revokeGrants(pm: GrantManager, grants: WalletGrant[]): Promise<number> {
  if (grants.length === 0) return 0
  const revoked = await pm.revokePermissions(grants.map(g => g.token))
  forgetCachedChecks(pm)
  return revoked.length
}
