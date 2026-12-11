import type { Ionicons } from '@expo/vector-icons'
import type { ComponentProps } from 'react'

type IconName = ComponentProps<typeof Ionicons>['name']

/**
 * The wallet's routes (app/wallet/*). `browser` is a button, not a screen: it goes back to the
 * Browser. `index` is Activity: the balance, Pay / Get paid and the whole activity list in one
 * tab. Collectibles is pushed over the wallet from Activity (/collectibles). `activity` and
 * `collectibles` forward for old links.
 */
export type WalletTab = 'browser' | 'index' | 'activity' | 'messages' | 'contacts' | 'collectibles' | 'settings'

/** The bar's tabs, in order: Activity in the middle. */
export const WALLET_TABS: { name: WalletTab; labelKey: string; icon: IconName }[] = [
  { name: 'browser', labelKey: 'browser', icon: 'globe-outline' },
  { name: 'messages', labelKey: 'nav_messages', icon: 'chatbubble-outline' },
  { name: 'index', labelKey: 'nav_activity', icon: 'time-outline' },
  { name: 'contacts', labelKey: 'nav_contacts', icon: 'people-outline' },
  { name: 'settings', labelKey: 'nav_settings', icon: 'settings-outline' }
]

/** Where each tab lives, for router.navigate from inside the wallet or from the Browser. */
export const WALLET_TAB_PATHS = {
  browser: '/',
  index: '/wallet',
  activity: '/wallet',
  messages: '/wallet/messages',
  contacts: '/wallet/contacts',
  collectibles: '/collectibles',
  settings: '/wallet/settings'
} as const satisfies Record<WalletTab, string>

/** The wallet tabs a return trip can land on (the Browser's Wallet button). */
export type ReturnTab = 'index' | 'messages' | 'contacts' | 'settings'

let lastTab: ReturnTab = 'index'

/** Remembered while the app runs: the wallet tab last shown, so the Browser's Wallet button goes back to it. */
export function rememberWalletTab(name: string) {
  if (name === 'index' || name === 'messages' || name === 'contacts' || name === 'settings') lastTab = name
}

/** Where the Browser's Wallet button opens: the tab last shown, Activity the first time. */
export function lastWalletTabPath(): string {
  return WALLET_TAB_PATHS[lastTab]
}
