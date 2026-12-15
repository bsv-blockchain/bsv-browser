/**
 * The app directory: Metanet apps published to the overlay (`ls_apps`), read the way desktop's
 * `metanet-apps` AppCatalog.findApps() reads them. That package isn't one of this app's
 * dependencies, so the one call the directory needs is ported here: ask the lookup service,
 * then decode each output's PushDrop field 0 as the listing's JSON. Malformed records are
 * skipped, never fatal.
 *
 * The network is always given (`networkPreset`), as desktop passes it: left to itself the
 * catalog would ask a wallet for its network, and the browser has none to ask.
 */
import { LookupResolver, PushDrop, Transaction, Utils, type LookupAnswer } from '@bsv/sdk'

export const METANET_APPS_LOOKUP_SERVICE = 'ls_apps'

/** A listing's metadata (metanet-apps `PublishedAppMetadata`). Only name, domain and icon are relied on. */
export interface PublishedAppMetadata {
  version?: string
  name: string
  description: string
  icon: string
  httpURL?: string
  uhrpURL?: string
  domain: string
  publisher?: string
  short_name?: string
  category?: string
  tags?: string[]
  release_date?: string
  changelog?: string
  banner_image_url?: string
  screenshot_urls?: string[]
}

export interface PublishedApp {
  metadata: PublishedAppMetadata
  token: { txid: string; outputIndex: number }
}

export type CatalogNetwork = 'mainnet' | 'testnet'

/** The JSON a listing carries, when it is one: a name or domain at least, strings where strings belong. */
export function parseListingJson(json: string): PublishedAppMetadata | null {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  const r = raw as Partial<PublishedAppMetadata> | null
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null
  if (typeof r.domain !== 'string' || !r.domain.trim()) return null
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined
  return {
    ...(text(r.version) ? { version: text(r.version) } : {}),
    name: text(r.name) ?? '',
    description: text(r.description) ?? '',
    icon: text(r.icon) ?? '',
    domain: r.domain.trim(),
    ...(text(r.httpURL) ? { httpURL: text(r.httpURL) } : {}),
    ...(text(r.uhrpURL) ? { uhrpURL: text(r.uhrpURL) } : {}),
    ...(text(r.publisher) ? { publisher: text(r.publisher) } : {}),
    ...(text(r.short_name) ? { short_name: text(r.short_name) } : {}),
    ...(text(r.category) ? { category: text(r.category) } : {}),
    ...(list(r.tags) ? { tags: list(r.tags) } : {}),
    ...(text(r.release_date) ? { release_date: text(r.release_date) } : {}),
    ...(text(r.changelog) ? { changelog: text(r.changelog) } : {}),
    ...(text(r.banner_image_url) ? { banner_image_url: text(r.banner_image_url) } : {}),
    ...(list(r.screenshot_urls) ? { screenshot_urls: list(r.screenshot_urls) } : {})
  }
}

/** One output of the lookup answer as a listing, or null when it isn't one. */
export type OutputDecoder = (beef: number[], outputIndex: number) => { txid: string; json: string } | null

/** PushDrop field 0 of the output, as text (metanet-apps' encoding). */
export const decodePushDropOutput: OutputDecoder = (beef, outputIndex) => {
  try {
    const tx = Transaction.fromBEEF(beef)
    const out = tx.outputs[outputIndex]
    if (!out) return null
    const decoded = PushDrop.decode(out.lockingScript)
    if (!decoded.fields.length) return null
    return { txid: tx.id('hex'), json: Utils.toUTF8(decoded.fields[0] as number[]) }
  } catch {
    return null
  }
}

/** The lookup answer's listings, malformed ones skipped, one per outpoint. */
export function parseLookupAnswer(answer: LookupAnswer | null | undefined, decode: OutputDecoder = decodePushDropOutput): PublishedApp[] {
  if (!answer || answer.type !== 'output-list' || !Array.isArray(answer.outputs)) return []
  const apps: PublishedApp[] = []
  const seen = new Set<string>()
  for (const output of answer.outputs) {
    const decoded = decode(output.beef, output.outputIndex)
    if (!decoded) continue
    const metadata = parseListingJson(decoded.json)
    if (!metadata) continue
    const key = `${decoded.txid}.${output.outputIndex}`
    if (seen.has(key)) continue
    seen.add(key)
    apps.push({ metadata, token: { txid: decoded.txid, outputIndex: output.outputIndex } })
  }
  return apps
}

/** Every listing in the directory on this network (AppCatalog.findApps(), as desktop calls it). */
export async function findApps(network: CatalogNetwork, resolver?: Pick<LookupResolver, 'query'>): Promise<PublishedApp[]> {
  const lookup = resolver ?? new LookupResolver({ networkPreset: network })
  const answer = await lookup.query({ service: METANET_APPS_LOOKUP_SERVICE, query: {} })
  return parseLookupAnswer(answer)
}
