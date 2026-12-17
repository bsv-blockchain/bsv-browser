/**
 * "Sign in on desktop" on Android: while a desktop session is connected, a foreground service
 * (modules/desktop-session) keeps the app, and so the relay connection, alive in the background,
 * with an ongoing "Signed in on desktop" notification and Disconnect. When a request from that
 * site waits for approval while the app is away, a notification brings the person to the sheet.
 *
 * The session itself is the toolbox's WalletConnectionProvider (keepAliveInBackground and
 * autoReconnect, app/_layout.tsx); this only reflects it. No push service: notifications are
 * built here, from requests the phone has already decrypted.
 */
import { useEffect, useRef } from 'react'
import { AppState, PermissionsAndroid, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useWalletConnection } from '@bsv/expo-wallet-toolbox/core/context/WalletConnectionContext'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import {
  clearDesktopRequest,
  desktopSessionAvailable,
  notifyDesktopRequest,
  onDesktopDisconnect,
  startDesktopSession,
  stopDesktopSession,
  updateDesktopSession
} from '@/modules/desktop-session'
import { features } from '@/shared/features'

const ASKED_KEY = 'desktopSessionNotifyAsked_v1'

const hostOf = (value: string | undefined | null): string => {
  if (!value) return ''
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).hostname.toLowerCase()
  } catch {
    return value.toLowerCase()
  }
}

/** Android 13+ asks once, the first time a desktop session connects. */
async function askForNotificationsOnce() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return
  try {
    if (await AsyncStorage.getItem(ASKED_KEY)) return
    await AsyncStorage.setItem(ASKED_KEY, '1')
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
  } catch {}
}

export function DesktopSessionKeepAlive() {
  const { t, i18n } = useTranslation()
  const { status, reconnecting, sessionMeta, disconnect } = useWalletConnection()
  const { spendingRequests, protocolRequests, groupRequests, certificateRequests, basketRequests } = useWallet()
  const enabled = features.desktopKeepAlive && desktopSessionAvailable()

  // the site of the live (or reconnecting) session; sessionMeta is cleared while it reconnects
  const siteRef = useRef('')
  if (sessionMeta?.origin) siteRef.current = hostOf(sessionMeta.origin)
  const runningRef = useRef(false)

  // start, update and stop the service with the session
  useEffect(() => {
    if (!enabled) return
    const site = siteRef.current
    const ongoing = (text: string) => ({
      title: t('desktop_session_title'),
      text,
      disconnect: t('desktop_session_disconnect'),
      channelName: t('desktop_session_channel')
    })
    if (status === 'connected' && site) {
      if (!runningRef.current) {
        runningRef.current = startDesktopSession(ongoing(site))
        void askForNotificationsOnce()
      } else updateDesktopSession(ongoing(site))
    } else if (reconnecting && runningRef.current) {
      updateDesktopSession(ongoing(t('desktop_session_reconnecting', { site })))
    } else if (!reconnecting && status !== 'connecting' && runningRef.current) {
      stopDesktopSession()
      runningRef.current = false
    }
  }, [enabled, status, reconnecting, sessionMeta, t, i18n.language])

  // stop on unmount
  useEffect(
    () => () => {
      if (runningRef.current) stopDesktopSession()
      runningRef.current = false
    },
    []
  )

  // Disconnect from the notification
  useEffect(() => (enabled ? onDesktopDisconnect(() => disconnect()) : undefined), [enabled, disconnect])

  // A request from the desktop site waiting for approval while the app is away: one notification
  const shownRef = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled || !runningRef.current) return
    const site = siteRef.current
    if (!site) return
    const sats = (n: number) => n.toLocaleString(i18n.language)
    const fromSite = <T extends { originator?: string; requestID: string }>(list: T[] | undefined) =>
      (list ?? []).find(r => hostOf(r.originator) === site)
    const spend = fromSite(spendingRequests)
    const group = fromSite(groupRequests)
    const cert = fromSite(certificateRequests)
    const proto = fromSite(protocolRequests)
    const basket = fromSite(basketRequests)
    const pending: { id: string; body: string } | null = spend
      ? { id: spend.requestID, body: t('desktop_request_pay', { site, amount: sats(spend.authorizationAmount) }) }
      : group
        ? { id: group.requestID, body: t('desktop_request_connect', { site }) }
        : cert
          ? { id: cert.requestID, body: t('desktop_request_details', { site }) }
          : proto
            ? { id: proto.requestID, body: t('desktop_request_keys', { site }) }
            : basket
              ? { id: basket.requestID, body: t('desktop_request_other', { site }) }
              : null
    if (!pending) {
      if (shownRef.current) clearDesktopRequest()
      shownRef.current = null
      return
    }
    if (pending.id === shownRef.current || AppState.currentState === 'active') return
    shownRef.current = pending.id
    notifyDesktopRequest(site, pending.body, t('desktop_request_channel'))
  }, [enabled, spendingRequests, protocolRequests, groupRequests, certificateRequests, basketRequests, t, i18n.language])

  // back in the app: the sheet is on screen, the notification can go
  useEffect(() => {
    if (!enabled) return
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active' && shownRef.current) clearDesktopRequest()
    })
    return () => sub.remove()
  }, [enabled])

  return null
}
