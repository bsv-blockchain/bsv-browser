/**
 * Every setting the address bar's search can jump to ("Settings: …", desktop's ⌘K), and the
 * words the wallet Settings tab's search field matches its rows by. One list, so the two agree:
 *
 *   wallet  the wallet Settings tab's rows (components/wallet/settings/WalletSettingsTab.tsx),
 *           opening their own screen or the tab itself;
 *   browser the browser's settings (components/browser/BrowserSettings.tsx), opening its sheet
 *           searched for that setting.
 *
 * Labels are translation keys; `terms` are English synonyms that match in any language (the
 * translated label and subtitle match too). Ranked by utils/palette/paletteSearch (word starts).
 */
import { Platform } from 'react-native'
import type { Ionicons } from '@expo/vector-icons'
import type { ComponentProps } from 'react'
import { WALLET_SETTINGS_ROUTES } from '@/components/wallet/settings/routes'
import { WALLET_TAB_PATHS } from '@/components/wallet/walletTabs'
import { searchCommands, type Searchable } from '@/utils/palette/paletteSearch'

type IconName = ComponentProps<typeof Ionicons>['name']

export type SettingTarget = { kind: 'route'; path: string } | { kind: 'browser-settings' }

export interface SettingEntry {
  /** unique; the wallet tab's rows use these keys to filter themselves */
  key: string
  labelKey: string
  subtitleKey?: string
  icon: IconName
  terms?: string
  target: SettingTarget
}

const route = (path: string): SettingTarget => ({ kind: 'route', path })
const tab = route(WALLET_TAB_PATHS.settings)
const browser: SettingTarget = { kind: 'browser-settings' }

/** The wallet Settings tab's rows (this profile's settings), in its order. */
export const WALLET_SETTINGS_INDEX: SettingEntry[] = [
  { key: 'checkup', labelKey: 'checkup_title', icon: 'shield-checkmark-outline', terms: 'security checkup health', target: tab },
  { key: 'profile', labelKey: 'profile', icon: 'person-circle-outline', terms: 'profiles name handle picture', target: route(WALLET_SETTINGS_ROUTES.profile) },
  { key: 'manageprofiles', labelKey: 'profiles_manage', icon: 'eye-off-outline', terms: 'profiles hide show order reorder', target: route('/manage-profiles') },
  { key: 'backup', labelKey: 'settings_v2_backup_title', subtitleKey: 'settings_v2_backup_hint', icon: 'key-outline', terms: 'backup recovery phrase seed words shares restore', target: route(WALLET_SETTINGS_ROUTES.backup) },
  { key: 'cloud', labelKey: 'checkup_cloud', icon: 'cloud-upload-outline', terms: 'cloud backup encrypted copy upload restore', target: route(WALLET_SETTINGS_ROUTES.cloudBackup) },
  { key: 'backupcheck', labelKey: 'sec_check_title', subtitleKey: 'backup_check_row_hint', icon: 'shield-checkmark-outline', terms: 'backup check test recovery phrase', target: route(WALLET_SETTINGS_ROUTES.backupCheck) },
  { key: 'devices', labelKey: 'copyd_devices_title', subtitleKey: 'copyd_devices_row_hint', icon: 'phone-portrait-outline', terms: 'devices computer desktop copy transfer move wallet sync', target: route(WALLET_SETTINGS_ROUTES.devices) },
  { key: 'identifier', labelKey: 'profile_identifier_section', subtitleKey: 'profile_show_qr_hint', icon: 'qr-code-outline', terms: 'identifier identity key qr code', target: tab },
  { key: 'trust', labelKey: 'settings_v2_trust_title', subtitleKey: 'settings_v2_trust_hint', icon: 'ribbon-outline', terms: 'trust certifiers certificates', target: route(WALLET_SETTINGS_ROUTES.trust) },
  { key: 'connections', labelKey: 'checkup_connected_apps', subtitleKey: 'checkup_connected_apps_subtitle', icon: 'link-outline', terms: 'connections apps paired computer desktop qr relay sign-in session', target: route(WALLET_SETTINGS_ROUTES.connections) },
  { key: 'walletaccess', labelKey: 'checkup_wallet_access', subtitleKey: 'wa_settings_subtitle', icon: 'wallet-outline', terms: 'sign-ins signins logins wallet access grants permissions revoke sites', target: route(WALLET_SETTINGS_ROUTES.walletAccess) },
  { key: 'blocked', labelKey: 'prompts_blocked_apps_title', icon: 'hand-left-outline', terms: 'blocked apps block unblock', target: route(WALLET_SETTINGS_ROUTES.blockedApps) },
  { key: 'currency', labelKey: 'settings_v2_currency_title', subtitleKey: 'settings_v2_currency_hint', icon: 'cash-outline', terms: 'currency unit fiat usd eur bsv sats', target: tab },
  { key: 'autopay', labelKey: 'checkup_auto_pay', subtitleKey: 'wset_auto_pay_hint', icon: 'flash-outline', terms: 'automatic payments auto pay limits', target: route(WALLET_SETTINGS_ROUTES.more) },
  { key: 'requests', labelKey: 'requests_who_title', subtitleKey: 'requests_who_settings_hint', icon: 'people-outline', terms: 'payment requests who can ask', target: route(WALLET_SETTINGS_ROUTES.requestPermissions) },
  { key: 'network', labelKey: 'settings_v2_network_title', icon: 'globe-outline', terms: 'network mainnet testnet chain', target: tab },
  { key: 'walletcheck', labelKey: 'wallet_diagnosis_title', subtitleKey: 'wallet_settings_diagnosis_hint', icon: 'checkmark-done-circle-outline', terms: 'troubleshooting check wallet stuck balance', target: route(WALLET_SETTINGS_ROUTES.walletCheck) },
  { key: 'export', labelKey: 'export_wallet_data', subtitleKey: 'settings_v2_wallet_data_hint', icon: 'share-outline', terms: 'export data file database', target: tab },
  { key: 'import', labelKey: 'import_wallet_data', icon: 'download-outline', terms: 'import data file database', target: tab },
  { key: 'advanced', labelKey: 'wallet_settings_advanced_title', subtitleKey: 'wset_more_hint', icon: 'options-outline', terms: 'advanced more storage message box servers', target: route(WALLET_SETTINGS_ROUTES.more) }
]

/** The browser's own settings (BrowserSettings' sheet, opened searched for the one chosen). */
export const BROWSER_SETTINGS_INDEX: SettingEntry[] = [
  { key: 'b-homepage', labelKey: 'homepage', icon: 'home-outline', terms: 'start page', target: browser },
  { key: 'b-engine', labelKey: 'search_engine', icon: 'search-outline', terms: 'google brave bing duckduckgo startpage', target: browser },
  { key: 'b-quicklinks', labelKey: 'quicklinks', subtitleKey: 'quicklinks_subtitle', icon: 'flash-outline', terms: 'quicklinks shortcuts', target: browser },
  { key: 'b-appearance', labelKey: 'appearance', icon: 'contrast-outline', terms: 'dark light theme mode', target: browser },
  { key: 'b-bar', labelKey: 'address_bar_at_top', icon: 'swap-vertical-outline', terms: 'toolbar position bottom', target: browser },
  { key: 'b-clear', labelKey: 'clear_browsing_data', icon: 'trash-bin-outline', terms: 'cookies cache history delete', target: browser },
  { key: 'b-perms', labelKey: 'site_permissions', subtitleKey: 'site_permissions_subtitle', icon: 'shield-checkmark-outline', terms: 'camera microphone location', target: browser },
  { key: 'b-suggest', labelKey: 'search_suggestions', subtitleKey: 'search_suggestions_subtitle', icon: 'sparkles-outline', terms: 'autocomplete search engine typing', target: browser },
  // Android only: the password manager is chosen in the system settings (modules/web-credentials)
  ...(Platform.OS === 'android'
    ? [{ key: 'b-passwords', labelKey: 'passwords_passkeys', subtitleKey: 'passwords_passkeys_subtitle', icon: 'key-outline', terms: 'password passkey autofill 1password bitwarden lastpass google credential', target: browser } as const]
    : []),
  { key: 'b-https', labelKey: 'https_upgrade', subtitleKey: 'https_upgrade_subtitle', icon: 'lock-closed-outline', terms: 'https secure http encryption', target: browser },
  { key: 'b-dangerous', labelKey: 'dangerous_sites', subtitleKey: 'dangerous_sites_subtitle', icon: 'warning-outline', terms: 'phishing malware scam safe browsing', target: browser },
  { key: 'b-bgplay', labelKey: 'background_play', subtitleKey: 'background_play_subtitle', icon: 'musical-notes-outline', terms: 'audio music podcast video picture in picture pip lock screen', target: browser },
  { key: 'b-popups', labelKey: 'block_popups', icon: 'albums-outline', terms: 'popup windows', target: browser },
  { key: 'b-privclose', labelKey: 'private_close_on_leave', icon: 'eye-off-outline', terms: 'incognito', target: browser },
  { key: 'b-privlock', labelKey: 'private_lock', subtitleKey: 'private_lock_subtitle', icon: 'lock-closed-outline', terms: 'face id passcode incognito', target: browser },
  { key: 'b-inactive', labelKey: 'close_inactive_tabs', icon: 'hourglass-outline', terms: 'tabs', target: browser },
  { key: 'b-inactivefold', labelKey: 'tabsv2_inactive_setting', icon: 'archive-outline', terms: 'tabs inactive old', target: browser },
  { key: 'b-textsize', labelKey: 'default_text_size', icon: 'text-outline', terms: 'font zoom', target: browser },
  { key: 'b-autoplay', labelKey: 'autoplay_media', icon: 'play-circle-outline', terms: 'video audio sound', target: browser },
  { key: 'b-language', labelKey: 'app_language', icon: 'language-outline', terms: 'language translate', target: browser },
  // Android only: WebView's page darkening and the browser role (modules/browser-actions)
  ...(Platform.OS === 'android'
    ? ([
        { key: 'b-darkpages', labelKey: 'dark_pages', subtitleKey: 'dark_pages_subtitle', icon: 'moon-outline', terms: 'dark mode night theme', target: browser },
        { key: 'b-default', labelKey: 'default_browser_title', subtitleKey: 'default_browser_subtitle', icon: 'globe-outline', terms: 'default browser links open', target: browser }
      ] as const)
    : []),
  // App-wide: the same for every profile, so in the app's settings, not a profile's
  { key: 'b-applock', labelKey: 'app_lock', subtitleKey: 'app_lock_subtitle', icon: 'finger-print-outline', terms: 'face id touch id fingerprint passcode pin biometric', target: browser },
  { key: 'b-lockafter', labelKey: 'app_lock_after', icon: 'timer-outline', terms: 'timeout auto lock', target: browser },
  { key: 'b-payauth', labelKey: 'payment_auth', subtitleKey: 'payment_auth_subtitle', icon: 'card-outline', terms: 'face id touch id biometric payment confirm', target: browser },
  { key: 'b-payauthover', labelKey: 'payment_auth_over', icon: 'cash-outline', terms: 'threshold amount limit sats', target: browser },
  { key: 'b-switcher', labelKey: 'hide_in_app_switcher', subtitleKey: 'hide_in_app_switcher_subtitle', icon: 'apps-outline', terms: 'recents multitasking snapshot privacy screen', target: browser },
  { key: 'b-logs', labelKey: 'wset_logs_title', icon: 'terminal-outline', terms: 'logs debugging', target: route(WALLET_SETTINGS_ROUTES.logs) }
]

export const SETTINGS_INDEX: SettingEntry[] = [...WALLET_SETTINGS_INDEX, ...BROWSER_SETTINGS_INDEX]

type Translate = (key: string, options?: Record<string, unknown>) => string

/** An entry as a search row: translated label and subtitle, synonyms as keywords. Search-only. */
export function settingSearchable(entry: SettingEntry, t: Translate): Searchable & { entry: SettingEntry } {
  return {
    id: `setting:${entry.key}`,
    title: t(entry.labelKey),
    subtitle: entry.subtitleKey ? t(entry.subtitleKey) : undefined,
    keywords: entry.terms ? [entry.terms] : [],
    searchOnly: true,
    entry
  }
}

/** The entries matching a query, best first (nothing until something is typed). */
export function searchSettings(entries: SettingEntry[], query: string, t: Translate): SettingEntry[] {
  if (!query.trim()) return []
  return searchCommands(
    entries.map(entry => settingSearchable(entry, t)),
    query
  ).map(row => row.entry)
}
