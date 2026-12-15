/**
 * The open wallet's collectibles, kept between visits (per profile, wallet and network) so going
 * into a collection and back doesn't read every basket again. A port of desktop's
 * useCollectibles.ts: pull to refresh and every send or burn read them again.
 *
 * `onOpen` (each time the Collectibles tab or a collection comes into view) and `refresh` (pull to
 * refresh) also take in collectibles other wallets delivered to this one's `collectibles_inbox`,
 * and retry sends whose delivery didn't go through.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { WalletInterface } from '@bsv/sdk'
import { useWallet, useWalletManagers, useWalletStatus } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileScopedKey } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { usePeerPayClientFactory } from '@bsv/expo-wallet-toolbox/ui/hooks/usePaymentRequests'
import type { Collectible } from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import {
  loadCollectibles,
  readOutbox,
  receiveCollectibles,
  retryOutbox,
  writeOutbox,
  type BasketFinder,
  type Inbox,
  type PendingDelivery
} from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesWallet'

interface Snapshot {
  items: Collectible[]
  loaded: boolean
  loading: boolean
  error: string
  failed: string[]
  at: number
  pending: PendingDelivery[]
  /** how many collectibles arrived at the last pickup (for the notice); 0 once seen */
  received: number
}
const EMPTY: Snapshot = { items: [], loaded: false, loading: false, error: '', failed: [], at: 0, pending: [], received: 0 }
/** How long a read stays fresh when coming back to the tab. */
const FRESH_MS = 60_000
/** How often opening the tab may ask the message box again (pull to refresh always does). */
const PICKUP_MS = 20_000

const cache = new Map<string, Snapshot>()
const listeners = new Set<() => void>()
const inFlight = new Map<string, Promise<void>>()
const lastPickup = new Map<string, number>()
const publish = (key: string, next: Partial<Snapshot>) => {
  cache.set(key, { ...(cache.get(key) ?? EMPTY), ...next })
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const OUTBOX_BASE = 'collectibles-outbox-v1'

export function useCollectibles() {
  const { managers, adminOriginator, storage } = useWalletManagers()
  const { walletBuilt, selectedNetwork } = useWalletStatus()
  const { walletUserId, activeProfile } = useWallet()
  const wallet = walletBuilt ? (managers?.permissionsManager as unknown as WalletInterface | undefined) : undefined
  const key = wallet ? `${activeProfile}:${walletUserId ?? ''}:${selectedNetwork}` : ''
  const snapshot = useSyncExternalStore(subscribe, () => (key ? (cache.get(key) ?? EMPTY) : EMPTY))
  const { getClient } = usePeerPayClientFactory()

  // Baskets come from this wallet user's rows only; without local storage the known baskets are read.
  const finder: BasketFinder = storage
    ? {
        findOutputBaskets: args =>
          storage.findOutputBaskets({
            partial: { ...args.partial, ...(typeof walletUserId === 'number' ? { userId: walletUserId } : {}) }
          } as never) as never
      }
    : null
  const outboxKey = `${profileScopedKey(OUTBOX_BASE, activeProfile)}:${selectedNetwork}`

  const live = useRef({ wallet, finder, adminOriginator, key, getClient, outboxKey })
  useLayoutEffect(() => {
    live.current = { wallet, finder, adminOriginator, key, getClient, outboxKey }
  })

  const reload = useCallback(async () => {
    const { wallet, finder, adminOriginator, key } = live.current
    if (!wallet || !key) return
    const running = inFlight.get(key)
    if (running) return running
    const run = (async () => {
      publish(key, { loading: true, error: '' })
      try {
        const { items, failed } = await loadCollectibles(wallet, adminOriginator, finder)
        publish(key, { items, failed, loaded: true, loading: false, error: '', at: Date.now() })
      } catch (error) {
        publish(key, { loading: false, error: (error as Error)?.message || 'error', at: Date.now() })
      }
    })().finally(() => inFlight.delete(key))
    inFlight.set(key, run)
    return run
  }, [])

  /** Takes in delivered collectibles and retries undelivered sends; reloads if any arrived. */
  const pickup = useCallback(
    async (force: boolean) => {
      const { wallet, adminOriginator, key, getClient, outboxKey } = live.current
      if (!wallet || !key) return
      if (!force && Date.now() - (lastPickup.get(key) ?? 0) < PICKUP_MS) return
      lastPickup.set(key, Date.now())
      const pending = await readOutbox(AsyncStorage, outboxKey)
      publish(key, { pending })
      let inbox: Inbox | null = null
      try {
        inbox = (await getClient()) as unknown as Inbox | null
      } catch {
        inbox = null
      }
      if (!inbox) return
      if (pending.length) {
        const left = await retryOutbox(inbox, pending)
        await writeOutbox(AsyncStorage, outboxKey, left)
        publish(key, { pending: left })
      }
      try {
        const count = await receiveCollectibles({ wallet, originator: adminOriginator, inbox })
        if (count > 0) {
          publish(key, { received: count })
          await reload()
        }
      } catch {
        /* tried again next visit */
      }
    },
    [reload]
  )

  /** The tab (or a collection) came into view: read again if stale, and pick up deliveries. */
  const onOpen = useCallback(() => {
    const { key } = live.current
    if (!key) return
    const current = cache.get(key)
    if (!current?.loaded || Date.now() - current.at > FRESH_MS) void reload()
    void pickup(false)
  }, [reload, pickup])

  /** Pull to refresh: everything again. */
  const refresh = useCallback(async () => {
    await Promise.all([reload(), pickup(true)])
  }, [reload, pickup])

  // A new wallet, profile or network: read it as soon as there is one.
  useEffect(() => {
    if (!key) return
    if (!cache.get(key)?.loaded) void reload()
  }, [key, reload])

  const addPending = useCallback(async (row: PendingDelivery) => {
    const { key, outboxKey } = live.current
    const rows = [...(await readOutbox(AsyncStorage, outboxKey)), row]
    await writeOutbox(AsyncStorage, outboxKey, rows)
    if (key) publish(key, { pending: rows })
  }, [])

  const retryPending = useCallback(async () => {
    await pickup(true)
  }, [pickup])

  const clearReceived = useCallback(() => {
    const { key } = live.current
    if (key) publish(key, { received: 0 })
  }, [])

  return {
    ...snapshot,
    /** No wallet yet (still building, or none): nothing to read. */
    ready: !!wallet,
    reload,
    refresh,
    onOpen,
    wallet,
    originator: adminOriginator,
    chain: selectedNetwork,
    storage,
    getInbox: getClient as () => Promise<Inbox | null>,
    addPending,
    retryPending,
    clearReceived
  }
}

export type CollectiblesData = ReturnType<typeof useCollectibles>
