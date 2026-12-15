import type { Ionicons } from '@expo/vector-icons'
import type { ComponentProps } from 'react'

type IconName = ComponentProps<typeof Ionicons>['name']

/** The wallet's routes (app/wallet/*). Collectibles has no tab: the Wallet tab opens it. */
export type WalletTab = 'index' | 'activity' | 'messages' | 'contacts' | 'collectibles' | 'settings'

/** The bar's tabs, in order: each one's label key and glyph (desktop's names, Ionicons outline icons). */
export const WALLET_TABS: { name: WalletTab; labelKey: string; icon: IconName }[] = [
  { name: 'index', labelKey: 'nav_wallet', icon: 'wallet-outline' },
  { name: 'activity', labelKey: 'nav_activity', icon: 'time-outline' },
  { name: 'messages', labelKey: 'nav_messages', icon: 'chatbubble-outline' },
  { name: 'contacts', labelKey: 'nav_contacts', icon: 'people-outline' },
  { name: 'settings', labelKey: 'nav_settings', icon: 'settings-outline' }
]

/** Where each tab lives, for router.navigate from inside the wallet or from the Browser. */
export const WALLET_TAB_PATHS = {
  index: '/wallet',
  activity: '/wallet/activity',
  messages: '/wallet/messages',
  contacts: '/wallet/contacts',
  collectibles: '/wallet/collectibles',
  settings: '/wallet/settings'
} as const satisfies Record<WalletTab, string>
