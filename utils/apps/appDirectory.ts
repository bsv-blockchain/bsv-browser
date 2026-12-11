/**
 * The app directory for this session: loaded once per network (the start page, the address
 * bar's search and the Verified badges share one load), kept while the app runs, and tried
 * again after a failure. It also feeds the toolbox's Verified check
 * (core/apps/verifiedApps.ts `setAppListingsSource`), so approval prompts and wallet access
 * can say "Verified" for a site whose listed publisher you trust.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { setAppListingsSource, type AppListing } from '@bsv/expo-wallet-toolbox/core/apps/verifiedApps'
import { getActiveProfile } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { findApps, type CatalogNetwork, type PublishedApp } from '@/utils/apps/appCatalog'
import { catalogCards, type AppCard } from '@/utils/apps/appsModel'

/** The open wallet's network as the directory knows it (every test network reads testnet's). */
export const catalogNetworkOf = (chain: string | undefined | null): CatalogNetwork => (chain === 'main' || !chain ? 'mainnet' : 'testnet')

/** The open profile's directory network, read synchronously (also before any wallet is built). */
export function currentCatalogNetwork(): CatalogNetwork {
  try {
    return catalogNetworkOf(getActiveProfile()?.network)
  } catch {
    return 'mainnet'
  }
}

export interface DirectoryState {
  cards: AppCard[]
  loading: boolean
  /** the last load failed (cards may still hold an earlier one) */
  failed: boolean
  /** a load has finished at least once, either way */
  settled: boolean
}

const EMPTY: DirectoryState = { cards: [], loading: false, failed: false, settled: false }

type Loader = (network: CatalogNetwork) => Promise<PublishedApp[]>
let loader: Loader = network => findApps(network)

const states = new Map<CatalogNetwork, DirectoryState>()
const pending = new Map<CatalogNetwork, Promise<PublishedApp[]>>()
const lastListings = new Map<CatalogNetwork, PublishedApp[]>()
const listeners = new Set<() => void>()

const stateOf = (network: CatalogNetwork) => states.get(network) ?? EMPTY
function set(network: CatalogNetwork, next: DirectoryState) {
  states.set(network, next)
  listeners.forEach(listener => listener())
}

/**
 * Load the directory for a network (once per session; `force` loads it again). Resolves with the
 * raw listings; a failure rejects, and the next call tries again.
 */
export function loadDirectory(network: CatalogNetwork, force = false): Promise<PublishedApp[]> {
  const running = pending.get(network)
  if (running && (!force || stateOf(network).loading)) return running
  const before = stateOf(network)
  if (!force && before.settled && !before.failed) return Promise.resolve(lastListings.get(network) ?? [])
  set(network, { ...before, loading: true })
  const started = loader(network)
  pending.set(network, started)
  started.then(
    listings => {
      lastListings.set(network, listings)
      set(network, { cards: catalogCards(listings), loading: false, failed: false, settled: true })
    },
    error => {
      console.warn('[Apps] Couldn’t load the app directory:', error)
      pending.delete(network)
      set(network, { ...stateOf(network), loading: false, failed: true, settled: true })
    }
  )
  return started
}

export function getDirectory(network: CatalogNetwork): DirectoryState {
  return stateOf(network)
}

export function subscribeDirectory(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The directory for a network, loading it on first use. `reload` tries again (after a failure). */
/** How long a failed directory load waits before trying again by itself, each time */
const RETRY_DELAYS_MS = [3000, 8000, 15000, 30000, 60000]

export function useAppDirectory(network: CatalogNetwork, enabled = true): DirectoryState & { reload: () => void } {
  const state = useSyncExternalStore(
    subscribeDirectory,
    () => stateOf(network),
    () => stateOf(network)
  )
  useEffect(() => {
    if (enabled) void loadDirectory(network).catch(() => {})
  }, [network, enabled])
  const reload = useCallback(() => {
    void loadDirectory(network, true).catch(() => {})
  }, [network])
  // Loads in the first half minute after launch tend to fail (the overlay lookups contend with the
  // wallet starting up), so a failed load tries again by itself, backing off, and shows as still
  // loading meanwhile; "Couldn't load" (with Try again) only once those run out.
  const [retries, setRetries] = useState(0)
  const retrying = state.failed && retries < RETRY_DELAYS_MS.length
  useEffect(() => {
    if (!enabled || !state.failed || retries >= RETRY_DELAYS_MS.length) return
    const timer = setTimeout(() => {
      setRetries(n => n + 1)
      void loadDirectory(network, true).catch(() => {})
    }, RETRY_DELAYS_MS[retries])
    return () => clearTimeout(timer)
  }, [enabled, state.failed, retries, network])
  const reloadNow = useCallback(() => {
    setRetries(RETRY_DELAYS_MS.length)
    reload()
  }, [reload])
  return { ...state, failed: state.failed && !retrying, loading: state.loading || retrying, reload: reloadNow }
}

/** The listings as the Verified check reads them: site, address and publisher. */
export const listingsOf = (apps: PublishedApp[]): AppListing[] =>
  apps.map(({ metadata }) => ({ domain: metadata.domain, url: metadata.httpURL, publisher: metadata.publisher }))

let registered = false

/** Hand the directory to the toolbox's Verified check (approval prompts, wallet access). Once. */
export function registerAppDirectory(): void {
  if (registered) return
  registered = true
  setAppListingsSource(async network => listingsOf(await loadDirectory(network)))
}

/** Test-only: a fake directory, and a clean session. */
export function __setDirectoryLoaderForTests(next: Loader | null): void {
  loader = next ?? (network => findApps(network))
  states.clear()
  pending.clear()
  lastListings.clear()
}
