/**
 * The wallet badge for each tab's site, read when the tabs screen opens:
 *   - connected: the wallet keeps a grant for the site (Wallet access), or an "Until I lock"
 *     approval;
 *   - waiting: a permission request from the site is queued for an answer;
 *   - blocked: the site is blocked on this profile (Blocked apps).
 * The rules are in utils/tabs/tabModel (walletStatusFor); this gathers the sets.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useWallet, useWalletQueues } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { sessionGrants } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import { listBlockedAppsNow } from '@bsv/expo-wallet-toolbox/core/permissions/blockedApps'
import { grantedHosts } from '@/utils/siteSecurity'
import { normalizeHost } from '@/utils/lookalike'
import { siteHost, walletStatusFor, type TabWalletStatus } from '@/utils/tabs/tabModel'

export interface TabWalletStatusApi {
  statusOf: (url: string) => TabWalletStatus
  /** A string that changes when any badge may have, for FlatList's extraData. */
  version: string
}

export function useTabWalletStatus(): TabWalletStatusApi {
  const { managers, adminOriginator } = useWallet()
  const queues = useWalletQueues()
  const pm = managers?.permissionsManager
  const [granted, setGranted] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!pm || !adminOriginator) return
    let alive = true
    void grantedHosts({ wallet: pm, adminOriginator } as Parameters<typeof grantedHosts>[0]).then(found => {
      if (alive && found) setGranted(found)
    })
    return () => {
      alive = false
    }
  }, [pm, adminOriginator])

  const waiting = useMemo(() => {
    const hosts = new Set<string>()
    const all = [
      ...queues.basketRequests,
      ...queues.certificateRequests,
      ...queues.protocolRequests,
      ...queues.spendingRequests,
      ...queues.groupRequests,
      ...queues.btmsRequests,
      ...queues.mandalaRequests
    ] as { originator?: string }[]
    for (const request of all) {
      const host = normalizeHost(request?.originator ?? '')
      if (host) hosts.add(host)
    }
    return hosts
  }, [queues])

  const blocked = useMemo(() => {
    try {
      return new Set(
        listBlockedAppsNow()
          .map(app => normalizeHost(app.origin))
          .filter(Boolean)
      )
    } catch {
      return new Set<string>()
    }
  }, [])

  const connected = useMemo(() => {
    const hosts = new Set(granted)
    try {
      for (const host of sessionGrants.hosts()) hosts.add(host)
    } catch {}
    return hosts
  }, [granted])

  const statusOf = useCallback(
    (url: string) => walletStatusFor(siteHost(url), { waiting, blocked, connected }),
    [waiting, blocked, connected]
  )
  const version = `${waiting.size}:${blocked.size}:${connected.size}`
  return { statusOf, version }
}
