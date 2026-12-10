import type { Ionicons } from '@expo/vector-icons'
import type { ComponentProps } from 'react'

type IconName = ComponentProps<typeof Ionicons>['name']

/** The wallet's tab routes (app/wallet/*), in the bar's order. */
export type WalletTab = 'index' | 'activity' | 'contacts' | 'collectibles' | 'settings'

/** Each tab's label key and glyph: desktop's navigation names and Ionicons outline icons. */
export const WALLET_TABS: { name: WalletTab; labelKey: string; icon: IconName }[] = [
  { name: 'index', labelKey: 'nav_wallet', icon: 'wallet-outline' },
  { name: 'activity', labelKey: 'nav_activity', icon: 'time-outline' },
  { name: 'contacts', labelKey: 'nav_contacts', icon: 'people-outline' },
  { name: 'collectibles', labelKey: 'nav_collectibles', icon: 'diamond-outline' },
  { name: 'settings', labelKey: 'nav_settings', icon: 'settings-outline' }
]

/** Where each tab lives, for router.navigate from inside the wallet or from the Browser. */
export const WALLET_TAB_PATHS = {
  index: '/wallet',
  activity: '/wallet/activity',
  contacts: '/wallet/contacts',
  collectibles: '/wallet/collectibles',
  settings: '/wallet/settings'
} as const satisfies Record<WalletTab, string>
