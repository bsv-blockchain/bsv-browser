/**
 * The app-icon quick actions (long-press the icon) and the widget's buttons: the phone's
 * version of desktop's tray menu (PR #158). Pay, Get paid, Scan and Copy payment link.
 *
 * Desktop's tray also has Lock wallet; here it's Copy payment link instead. A quick action
 * opens the app, so "Lock" would open the app only to lock it in front of you; with app lock
 * on, the app already locks when you leave it, and with it off there's nothing to lock.
 *
 * The titles are set at runtime, so they follow the app's language rather than the phone's.
 * Each action runs once the browser has restored its tabs (a cold start would otherwise replace
 * the screen the action opened) and the app is unlocked: with app lock on, Face ID first.
 */
import { useCallback, useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import { router } from 'expo-router'
import { when } from 'mobx'
import { useTranslation } from 'react-i18next'
import * as Clipboard from 'expo-clipboard'
import * as QuickActions from 'expo-quick-actions'
import { useQuickActionCallback } from 'expo-quick-actions/hooks'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { getActiveProfile, getActiveProfileIndex } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { peerPayLinkFor, readMessageBoxUrl } from '@bsv/expo-wallet-toolbox/core/pay/rails/handle'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import tabStore from '@/stores/TabStore'
import securityStore from '@/stores/securityStore'
import {
  isQuickActionId,
  quickActionRoute,
  subscribeQueuedQuickActions,
  takeQueuedQuickActions,
  type QuickActionId
} from '@/utils/quickActions'

/** SF Symbols on iOS; on Android, drawables shipped by modules/widget-bridge. */
const ICONS: Record<string, { ios: string; android: string }> = {
  pay: { ios: 'symbol:arrow.up.right', android: 'bsv_shortcut_pay' },
  get_paid: { ios: 'symbol:arrow.down.left', android: 'bsv_shortcut_get_paid' },
  scan: { ios: 'symbol:qrcode.viewfinder', android: 'bsv_shortcut_scan' },
  copy_link: { ios: 'symbol:link', android: 'bsv_shortcut_link' }
}

export function useQuickActions() {
  const { t, i18n } = useTranslation()
  const { selectedNetwork } = useWallet()
  const network = useRef(selectedNetwork)
  useEffect(() => {
    network.current = selectedNetwork
  }, [selectedNetwork])
  /** Only the newest action runs: two taps while locked open one screen, not two. */
  const latest = useRef(0)

  useEffect(() => {
    const icon = (id: string) => (Platform.OS === 'ios' ? ICONS[id].ios : ICONS[id].android)
    QuickActions.setItems([
      { id: 'pay', title: t('pay_direction_pay'), icon: icon('pay') },
      { id: 'get_paid', title: t('pay_direction_receive'), icon: icon('get_paid') },
      { id: 'scan', title: t('home_tile_scan'), icon: icon('scan') },
      { id: 'copy_link', title: t('qa_copy_payment_link'), icon: icon('copy_link') }
    ]).catch(() => {})
  }, [t, i18n.language])

  const run = useCallback(
    async (id: QuickActionId) => {
      const ticket = ++latest.current
      await when(() => tabStore.isInitialized && securityStore.loaded && !securityStore.locked)
      if (ticket !== latest.current) return

      const profile = getActiveProfile()
      // No wallet on this phone yet: the Wallet tab is where one is made.
      if (!profile?.identityKey) {
        router.push('/wallet')
        return
      }
      if (id === 'copy_link') {
        try {
          const messageBoxUrl = await readMessageBoxUrl(network.current, getActiveProfileIndex())
          await Clipboard.setStringAsync(peerPayLinkFor(profile.identityKey, undefined, messageBoxUrl))
          showToast(t('qa_payment_link_copied'))
        } catch {
          showToast(t('collect_copy_failed'), { type: 'error' })
        }
        return
      }
      const route = quickActionRoute(id)
      if (route) router.push(route as Parameters<typeof router.push>[0])
    },
    [t]
  )

  // useQuickActionCallback replays the launch action whenever its callback changes (a new
  // language makes a new `run`): the launch action runs once.
  const launchHandled = useRef(false)
  const onAction = useCallback(
    (action: QuickActions.Action) => {
      if (action === QuickActions.initial) {
        if (launchHandled.current) return
        launchHandled.current = true
      }
      if (isQuickActionId(action.id)) void run(action.id)
    },
    [run]
  )
  useQuickActionCallback(onAction)

  // The widget's buttons (bsv-browser://quick/…), handed over by app/+native-intent.ts.
  useEffect(() => {
    const drain = () => takeQueuedQuickActions().forEach(id => void run(id))
    drain()
    return subscribeQueuedQuickActions(drain)
  }, [run])
}
