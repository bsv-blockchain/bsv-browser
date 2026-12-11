/**
 * The approval controls' local data for the open wallet (the toolbox's core/permissions), kept
 * current on screen: blocked apps and the request log re-read whenever either changes.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { subscribePermissionData } from '@bsv/expo-wallet-toolbox/core/permissions/store'
import {
  blockAppNow,
  isBlockedNow,
  listBlockedAppsNow,
  unblockAppNow,
  type BlockedApp
} from '@bsv/expo-wallet-toolbox/core/permissions/blockedApps'
import { listRequestsNow, type RequestLogEntry } from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'
import { blockAndDenyAll } from '@bsv/expo-wallet-toolbox/core/permissions/permissionFlow'
import {
  listTrustedSitesNow,
  setTrustPayLimitNow,
  subscribeTrustedSites,
  trustedSiteNow,
  trustSiteNow,
  untrustSiteNow,
  type TrustedSite
} from '@bsv/expo-wallet-toolbox/core/permissions/trustedSites'

let version = 0
const subscribe = (fn: () => void) =>
  subscribePermissionData(() => {
    version++
    fn()
  })
const getVersion = () => version

/** A number that changes whenever the approval data does. */
export function usePermissionDataVersion(): number {
  return useSyncExternalStore(subscribe, getVersion, getVersion)
}

/** The open profile's blocked apps, most recently blocked first. */
export function useBlockedApps(): BlockedApp[] {
  const v = usePermissionDataVersion()
  return useMemo(() => {
    void v
    return listBlockedAppsNow()
  }, [v])
}

/** Whether the open profile blocked `host`, with block / unblock. */
export function useBlockState(host: string | undefined) {
  const v = usePermissionDataVersion()
  const blocked = useMemo(() => {
    void v
    return !!host && isBlockedNow(host)
  }, [host, v])
  const unblock = useCallback(() => {
    if (host) unblockAppNow(host)
  }, [host])
  const block = useCallback(
    async (protectedOrigins: string[] = []) => (host ? blockAndDenyAll(host, protectedOrigins) : false),
    [host]
  )
  return { blocked, block, unblock }
}

/** The open wallet's request log (one site's when `origin` is given), newest first. */
export function useRequestLog(origin?: string): RequestLogEntry[] {
  const v = usePermissionDataVersion()
  return useMemo(() => {
    void v
    return listRequestsNow(origin)
  }, [origin, v])
}

/** "Now", moved on once a minute so "2 min ago" and expiry states stay true while a page is open. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export { blockAppNow, unblockAppNow }

let trustVersion = 0
const subscribeTrust = (fn: () => void) => {
  const a = subscribeTrustedSites(() => {
    trustVersion++
    fn()
  })
  const b = subscribePermissionData(() => {
    trustVersion++
    fn()
  })
  return () => {
    a()
    b()
  }
}
const getTrustVersion = () => trustVersion

/** The open profile's "Approve everything" sites, most recently trusted first. */
export function useTrustedSites(): TrustedSite[] {
  const v = useSyncExternalStore(subscribeTrust, getTrustVersion, getTrustVersion)
  return useMemo(() => {
    void v
    return listTrustedSitesNow()
  }, [v])
}

/** Whether `host` approves everything on the open profile, with its trust. */
export function useTrustState(host: string | undefined): TrustedSite | undefined {
  const sites = useTrustedSites()
  return useMemo(() => (host ? trustedSiteNow(host) : undefined), [host, sites]) // eslint-disable-line react-hooks/exhaustive-deps
}

export { trustSiteNow, untrustSiteNow, setTrustPayLimitNow }
