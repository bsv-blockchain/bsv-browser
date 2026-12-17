/**
 * Menu → Settings: the browser's own settings, in one place.
 *
 *   Browser            — homepage, search engine, appearance, address bar position
 *   Privacy & security — clear data, site permissions, pop-ups, private tabs
 *   Security           — app lock, Face ID for payments, hide in app switcher: app-wide,
 *                        the same for every profile, so here and not in a profile's settings
 *   Wallet             — one row, "<profile> Settings": that profile's own settings
 *                        (components/wallet/settings/WalletSettingsTab)
 *   Tabs / Content     — inactive tabs, default text size, autoplay
 *   Language           — app language
 *   Help & legal       — help, the tour again, privacy policy, licences
 *   About              — the app version, logs and the bug-report link
 */
import { ThemedSwitch } from '@bsv/expo-wallet-toolbox/ui/components/ui/ThemedSwitch'
import React, { useEffect, useState } from 'react'
import {
  Keyboard,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, radii, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { ChoiceRow, type ChoiceOption } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceRow'
import { DEFAULT_HOMEPAGE_URL, SEARCH_ENGINES, DEFAULT_SEARCH_ENGINE_ID } from '@/shared/constants'
import { useSheet } from '@/context/SheetContext'
import { SearchEngineIcon } from '@/components/browser/SearchEngineIcon'
import uiStore from '@/stores/uiStore'
import appearanceStore, { type AppearanceMode } from '@/stores/appearanceStore'
import packageJson from '@/package.json'
import { bugReportUrl } from '@/utils/bugReport'
import { router } from 'expo-router'
import * as LocalAuthentication from 'expo-local-authentication'
import { useLanguage } from '@bsv/expo-wallet-toolbox/core/i18n/translations'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import browserPrefsStore, { type InactiveFoldAfter, type InactiveTabsAfter } from '@/stores/browserPrefsStore'
import securityStore from '@/stores/securityStore'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { useSecurityControls } from '@/components/settings/useSecurityControls'
import { WALLET_TAB_PATHS } from '@/components/wallet/walletTabs'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { WALLET_SETTINGS_ROUTES } from '@/components/wallet/settings/routes'
import textSizeStore from '@/stores/textSizeStore'
import onboardingStore from '@/stores/onboardingStore'
import tabStore from '@/stores/TabStore'
import { LANGUAGE_NAMES } from '@/shared/languages'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import contentBlockingStore from '@/stores/contentBlockingStore'
import dangerousSitesStore from '@/stores/dangerousSitesStore'
import { hasWebCredentials, openPasswordManagerSettings } from '@/modules/web-credentials'
import { canBlockContent } from '@/modules/key-commands'
import { canSetDefaultBrowser, isDefaultBrowser, requestDefaultBrowser } from '@/modules/browser-actions'
import { features } from '@/shared/features'

const HELP_URL = 'https://mobile.bsvb.tech/support.html'
const PRIVACY_URL = 'https://mobile.bsvb.tech/privacy.html'
const LICENCES_URL = 'https://github.com/bsv-blockchain/bsv-browser/blob/master/NOTICE'

const INACTIVE_LABELS: Record<InactiveTabsAfter, string> = {
  never: 'inactive_never',
  day: 'inactive_day',
  week: 'inactive_week',
  month: 'inactive_month'
}

/** Tabs screen → Inactive tabs: after how many days a tab folds away (Chrome's 7, 14, 21). */
const INACTIVE_FOLD_DAYS: Record<InactiveFoldAfter, number> = { days7: 7, days14: 14, days21: 21, never: 0 }

const APPEARANCE_MODES: AppearanceMode[] = ['system', 'light', 'dark']
const APPEARANCE_LABELS: Record<AppearanceMode, string> = {
  system: 'appearance_system',
  light: 'appearance_light',
  dark: 'appearance_dark'
}
const hostOf = (url: string) => {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

const BrowserSettingsBase: React.FC = () => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const { getItem, setItem } = useLocalStorage()
  const sheet = useSheet()

  const [homepageUrl, setHomepageUrl] = useState(DEFAULT_HOMEPAGE_URL)
  const [homepageDraft, setHomepageDraft] = useState(DEFAULT_HOMEPAGE_URL)
  const [editingHomepage, setEditingHomepage] = useState(false)
  const [searchEngineId, setSearchEngineId] = useState(DEFAULT_SEARCH_ENGINE_ID)
  const { currentLanguage, setCurrentLanguage } = useLanguage()
  const prefs = browserPrefsStore.prefs
  const setDangerous = (v: boolean) => {
    browserPrefsStore.set('dangerousSiteWarnings', v)
    // turning it on fetches the list if this phone doesn't have it yet
    if (v) void dangerousSitesStore.start(true)
  }

  const openPage = (url: string) => {
    tabStore.newTab(url)
    sheet.close()
  }

  useEffect(() => {
    ;(async () => {
      const stored = await getItem('homepageUrl')
      if (stored) {
        setHomepageUrl(stored)
        setHomepageDraft(stored)
      }
      const storedEngine = await getItem('searchEngineId')
      if (storedEngine) setSearchEngineId(storedEngine)
    })()
  }, [getItem])

  const saveHomepageUrl = async () => {
    let trimmed = homepageDraft.trim()
    if (trimmed && !trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      trimmed = 'https://' + trimmed
    }
    if (trimmed) {
      setHomepageUrl(trimmed)
      setHomepageDraft(trimmed)
      await setItem('homepageUrl', trimmed)
    }
    setEditingHomepage(false)
    Keyboard.dismiss()
  }

  const cancelHomepageEdit = () => {
    setHomepageDraft(homepageUrl)
    setEditingHomepage(false)
    Keyboard.dismiss()
  }

  const selectSearchEngine = async (id: string) => {
    setSearchEngineId(id)
    await setItem('searchEngineId', id)
  }

  const selectedEngine = SEARCH_ENGINES.find(e => e.id === searchEngineId) ?? SEARCH_ENGINES[0]

  /* ── The short lists, picked in place from a menu on their row ── */
  const engineChoice = {
    value: searchEngineId,
    options: SEARCH_ENGINES.map(engine => ({
      key: engine.id,
      label: engine.label,
      leading: <SearchEngineIcon id={engine.id} size={22} />
    })),
    onChange: (id: string) => void selectSearchEngine(id)
  }
  const appearanceChoice = {
    value: appearanceStore.mode as string,
    options: APPEARANCE_MODES.map(mode => ({ key: mode as string, label: t(APPEARANCE_LABELS[mode]) })),
    onChange: (mode: string) => appearanceStore.setMode(mode as AppearanceMode)
  }
  const { lockAfterChoice, payAuthChoice, setAppLock, setPaymentAuth } = useSecurityControls()
  const showDefaultBrowser = canSetDefaultBrowser && !isDefaultBrowser()
  // "<profile> Settings": the row into the active profile's own settings
  const { profiles, activeProfile } = useWallet()
  const profileSettingsTitle = t('wallet_settings_title', {
    name: profileLabel(profiles.find(p => p.index === activeProfile) ?? { index: activeProfile }, t)
  })
  /** The wallet's Settings tab, where security lives; `path` opens one of its places instead. */
  const openWalletSettings = (path: string = WALLET_TAB_PATHS.settings) => {
    sheet.close()
    router.push(path as never)
  }
  const inactiveChoice = {
    value: prefs.closeInactiveTabs as string,
    options: (Object.keys(INACTIVE_LABELS) as InactiveTabsAfter[]).map(key => ({
      key: key as string,
      label: t(INACTIVE_LABELS[key])
    })),
    onChange: (key: string) => browserPrefsStore.set('closeInactiveTabs', key as InactiveTabsAfter)
  }
  const inactiveFoldChoice = {
    value: prefs.inactiveTabsAfter as string,
    options: (Object.keys(INACTIVE_FOLD_DAYS) as InactiveFoldAfter[]).map(key => ({
      key: key as string,
      label: key === 'never' ? t('inactive_never') : t('tabsv2_inactive_days', { count: INACTIVE_FOLD_DAYS[key] })
    })),
    onChange: (key: string) => browserPrefsStore.set('inactiveTabsAfter', key as InactiveFoldAfter)
  }
  const languageChoice = {
    value: currentLanguage,
    options: Object.entries(LANGUAGE_NAMES).map(([code, name]) => ({
      key: code,
      label: name,
      accessibilityLanguage: code
    })),
    onChange: (code: string) => setCurrentLanguage(code)
  }

  /* ── Search: every setting, findable by its name, subtitle, section or a synonym ── */
  // Opened from the address bar's "Settings: …" result: start searched for that setting.
  const [query, setQuery] = useState(() => (typeof sheet.params?.query === 'string' ? sheet.params.query : ''))
  const reveal = (fn: () => void) => () => {
    setQuery('')
    Keyboard.dismiss()
    fn()
  }
  type Entry = {
    key: string
    label: string
    section: string
    icon: React.ComponentProps<typeof Ionicons>['name']
    subtitle?: string
    terms?: string
    onPress?: () => void
    toggle?: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }
    choice?: { value: string; options: ChoiceOption<string>[]; onChange: (key: string) => void }
  }
  const entries: Entry[] = [
    {
      key: 'homepage',
      label: t('homepage'),
      section: t('browser'),
      icon: 'home-outline',
      terms: 'start page',
      onPress: reveal(() => setEditingHomepage(true))
    },
    {
      key: 'engine',
      label: t('search_engine'),
      section: t('browser'),
      icon: 'search-outline',
      subtitle: selectedEngine.label,
      terms: 'google brave bing duckduckgo startpage',
      choice: engineChoice
    },
    {
      key: 'suggest',
      label: t('search_suggestions'),
      section: t('browser'),
      icon: 'sparkles-outline',
      subtitle: t('search_suggestions_subtitle'),
      terms: 'autocomplete search engine typing',
      toggle: { value: prefs.searchSuggestions, onChange: v => browserPrefsStore.set('searchSuggestions', v) }
    },
    {
      key: 'newTabTyping',
      label: t('new_tab_typing'),
      section: t('browser'),
      icon: 'create-outline',
      subtitle: t('new_tab_typing_subtitle'),
      terms: 'keyboard new tab focus address bar start page',
      toggle: { value: prefs.typeOnNewTab, onChange: v => browserPrefsStore.set('typeOnNewTab', v) }
    },
    {
      key: 'keywords',
      label: t('quicklinks'),
      section: t('browser'),
      icon: 'flash-outline',
      subtitle: t('quicklinks_subtitle'),
      terms: 'quicklinks shortcuts',
      onPress: reveal(() => sheet.push('quicklinks'))
    },
    {
      key: 'appearance',
      label: t('appearance'),
      section: t('browser'),
      icon: 'contrast-outline',
      terms: 'dark light theme mode',
      choice: appearanceChoice
    },
    {
      key: 'bar',
      label: t('address_bar_at_top'),
      section: t('browser'),
      icon: 'swap-vertical-outline',
      terms: 'toolbar position bottom',
      toggle: { value: uiStore.addressBarAtTop, onChange: uiStore.requestAddressBarPosition }
    },
    {
      key: 'clear',
      label: t('clear_browsing_data'),
      section: t('settings_privacy_section'),
      icon: 'trash-bin-outline',
      terms: 'cookies cache history delete',
      onPress: reveal(() => sheet.push('clear-data'))
    },
    {
      key: 'perms',
      label: t('site_permissions'),
      section: t('settings_privacy_section'),
      icon: 'shield-checkmark-outline',
      subtitle: t('site_permissions_subtitle'),
      terms: 'camera microphone location',
      onPress: reveal(() => sheet.push('permissions'))
    },
    ...(hasWebCredentials
      ? [
          {
            key: 'passwords',
            label: t('passwords_passkeys'),
            section: t('settings_privacy_section'),
            icon: 'key-outline' as const,
            subtitle: t('passwords_passkeys_subtitle'),
            terms: 'password passkey autofill 1password bitwarden lastpass google credential',
            onPress: reveal(() => openPasswordManagerSettings())
          }
        ]
      : []),
    {
      key: 'https',
      label: t('https_upgrade'),
      section: t('settings_privacy_section'),
      icon: 'lock-closed-outline',
      subtitle: t('https_upgrade_subtitle'),
      terms: 'https secure http encryption',
      toggle: { value: prefs.httpsUpgrade, onChange: v => browserPrefsStore.set('httpsUpgrade', v) }
    },
    {
      key: 'dangerous',
      label: t('dangerous_sites'),
      section: t('settings_privacy_section'),
      icon: 'warning-outline',
      subtitle: t('dangerous_sites_subtitle'),
      terms: 'phishing malware scam safe browsing',
      toggle: { value: prefs.dangerousSiteWarnings, onChange: setDangerous }
    },
    {
      key: 'popups',
      label: t('block_popups'),
      section: t('settings_privacy_section'),
      icon: 'albums-outline',
      terms: 'popup windows',
      toggle: { value: prefs.blockPopups, onChange: v => browserPrefsStore.set('blockPopups', v) }
    },
    {
      key: 'privclose',
      label: t('private_close_on_leave'),
      section: t('settings_privacy_section'),
      icon: 'eye-off-outline',
      terms: 'incognito',
      toggle: { value: prefs.closePrivateOnLeave, onChange: v => browserPrefsStore.set('closePrivateOnLeave', v) }
    },
    {
      key: 'privlock',
      label: t('private_lock'),
      section: t('settings_privacy_section'),
      icon: 'lock-closed-outline',
      subtitle: t('private_lock_subtitle'),
      terms: 'face id passcode incognito',
      toggle: {
        value: prefs.lockPrivateTabs,
        onChange: v => browserPrefsStore.set('lockPrivateTabs', v),
        disabled: prefs.closePrivateOnLeave
      }
    },
    {
      key: 'walletsec',
      label: profileSettingsTitle,
      section: t('wallet'),
      icon: 'wallet-outline',
      subtitle: t('profile_settings_row_subtitle'),
      terms: 'wallet security settings lock face id backup',
      onPress: reveal(() => openWalletSettings())
    },
    {
      key: 'checkup',
      label: t('checkup_title'),
      section: t('settings_security_section'),
      icon: 'shield-checkmark-outline',
      subtitle: t('checkup_row_subtitle'),
      terms: 'security checkup backup recovery phrase watchtower health',
      onPress: reveal(() => sheet.push('security-checkup'))
    },
    {
      key: 'applock',
      label: t('app_lock'),
      section: t('settings_security_section'),
      icon: 'finger-print-outline',
      subtitle: t('app_lock_subtitle'),
      terms: 'face id touch id fingerprint passcode pin biometric',
      toggle: { value: securityStore.appLockEnabled, onChange: v => void setAppLock(v) }
    },
    ...(securityStore.appLockEnabled
      ? [
          {
            key: 'lockafter',
            label: t('app_lock_after'),
            section: t('settings_security_section'),
            icon: 'timer-outline' as const,
            terms: 'timeout auto lock',
            choice: lockAfterChoice
          }
        ]
      : []),
    {
      key: 'payauth',
      label: t('payment_auth'),
      section: t('settings_security_section'),
      icon: 'card-outline',
      subtitle: t('payment_auth_subtitle'),
      terms: 'face id touch id fingerprint passcode biometric payment send confirm',
      toggle: {
        value: securityStore.paymentAuthEnabled,
        onChange: v => void setPaymentAuth(v),
        disabled: securityStore.authInFlight
      }
    },
    ...(securityStore.paymentAuthEnabled
      ? [
          {
            key: 'payauthover',
            label: t('payment_auth_over'),
            section: t('settings_security_section'),
            icon: 'cash-outline' as const,
            terms: 'threshold amount limit sats',
            choice: payAuthChoice
          }
        ]
      : []),
    {
      key: 'switcher',
      label: t('hide_in_app_switcher'),
      section: t('settings_security_section'),
      icon: 'apps-outline',
      subtitle: t('hide_in_app_switcher_subtitle'),
      terms: 'recents multitasking snapshot privacy screen',
      toggle: { value: securityStore.hideInAppSwitcher, onChange: v => securityStore.setHideInAppSwitcher(v) }
    },
    {
      key: 'inactive',
      label: t('close_inactive_tabs'),
      section: t('tabs'),
      icon: 'hourglass-outline',
      choice: inactiveChoice
    },
    {
      key: 'inactivefold',
      label: t('tabsv2_inactive_setting'),
      section: t('tabs'),
      icon: 'archive-outline',
      terms: 'inactive old',
      choice: inactiveFoldChoice
    },
    {
      key: 'textsize',
      label: t('default_text_size'),
      section: t('settings_content_section'),
      icon: 'text-outline',
      terms: 'font zoom',
      onPress: reveal(() => {})
    },
    {
      key: 'autoplay',
      label: t('autoplay_media'),
      section: t('settings_content_section'),
      icon: 'play-circle-outline',
      terms: 'video audio sound',
      toggle: { value: prefs.autoplayMedia, onChange: v => browserPrefsStore.set('autoplayMedia', v) }
    },
    {
      key: 'bgplay',
      label: t('background_play'),
      section: t('settings_content_section'),
      icon: 'musical-notes-outline',
      subtitle: t('background_play_subtitle'),
      terms: 'audio music podcast video picture in picture pip lock screen',
      toggle: { value: prefs.backgroundPlay, onChange: v => browserPrefsStore.set('backgroundPlay', v) }
    },
    ...(features.darkPages
      ? [
          {
            key: 'darkpages',
            label: t('dark_pages'),
            section: t('settings_content_section'),
            icon: 'moon-outline' as const,
            subtitle: t('dark_pages_subtitle'),
            terms: 'dark mode night theme invert',
            toggle: { value: prefs.darkPages, onChange: (v: boolean) => browserPrefsStore.set('darkPages', v) }
          }
        ]
      : []),
    ...(showDefaultBrowser
      ? [
          {
            key: 'defaultbrowser',
            label: t('default_browser_title'),
            section: t('browser'),
            icon: 'globe-outline' as const,
            subtitle: t('default_browser_subtitle'),
            terms: 'default browser links open',
            onPress: () => requestDefaultBrowser()
          }
        ]
      : []),
    {
      key: 'language',
      label: t('app_language'),
      section: t('settings_language_section'),
      icon: 'language-outline',
      subtitle: LANGUAGE_NAMES[currentLanguage],
      choice: languageChoice
    },
    // The wallet's own places, all in its Settings tab (or one screen away from it).
    {
      key: 'wbackup',
      label: t('settings_v2_backup_title'),
      section: profileSettingsTitle,
      icon: 'key-outline',
      subtitle: t('settings_v2_backup_hint'),
      terms: 'backup recovery phrase seed words shares restore',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.backup))
    },
    {
      key: 'wprofile',
      label: t('profile'),
      section: profileSettingsTitle,
      icon: 'person-circle-outline',
      terms: 'profiles name handle identifier identity key',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.profile))
    },
    {
      key: 'wtrust',
      label: t('settings_v2_trust_title'),
      section: profileSettingsTitle,
      icon: 'ribbon-outline',
      subtitle: t('settings_v2_trust_hint'),
      terms: 'trust certifiers certificates',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.trust))
    },
    {
      key: 'wapps',
      label: t('checkup_connected_apps'),
      section: profileSettingsTitle,
      icon: 'link-outline',
      subtitle: t('checkup_connected_apps_subtitle'),
      terms: 'connections apps paired auto-pay limits',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.connections))
    },
    {
      key: 'waccess',
      label: t('checkup_wallet_access'),
      section: profileSettingsTitle,
      icon: 'wallet-outline',
      subtitle: t('wa_settings_subtitle'),
      terms: 'grants permissions revoke sites',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.walletAccess))
    },
    {
      key: 'wcurrency',
      label: t('settings_v2_currency_title'),
      section: profileSettingsTitle,
      icon: 'cash-outline',
      subtitle: t('settings_v2_currency_hint'),
      terms: 'currency unit fiat usd eur bsv sats',
      onPress: reveal(() => openWalletSettings())
    },
    {
      key: 'wnetwork',
      label: t('settings_v2_network_title'),
      section: profileSettingsTitle,
      icon: 'globe-outline',
      terms: 'network mainnet testnet chain',
      onPress: reveal(() => openWalletSettings())
    },
    {
      key: 'wcheck',
      label: t('wallet_diagnosis_title'),
      section: profileSettingsTitle,
      icon: 'checkmark-done-circle-outline',
      subtitle: t('wallet_settings_diagnosis_hint'),
      terms: 'troubleshooting check wallet stuck balance',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.walletCheck))
    },
    {
      key: 'wdata',
      label: t('settings_v2_wallet_data_title'),
      section: profileSettingsTitle,
      icon: 'share-outline',
      subtitle: t('settings_v2_wallet_data_hint'),
      terms: 'export import data file database',
      onPress: reveal(() => openWalletSettings())
    },
    {
      key: 'wlogs',
      label: t('wset_logs_title'),
      section: t('settings_about_section'),
      icon: 'terminal-outline',
      terms: 'logs debugging',
      onPress: reveal(() => openWalletSettings(WALLET_SETTINGS_ROUTES.logs))
    },
    {
      key: 'help',
      label: t('help'),
      section: t('settings_help_section'),
      icon: 'help-circle-outline',
      terms: 'support',
      onPress: reveal(() => openPage(HELP_URL))
    },
    {
      key: 'tour',
      label: t('take_the_tour'),
      section: t('settings_help_section'),
      icon: 'sparkles-outline',
      terms: 'onboarding intro',
      onPress: reveal(() => {
        sheet.close()
        onboardingStore.replay()
      })
    },
    {
      key: 'privacy',
      label: t('privacy_policy'),
      section: t('settings_help_section'),
      icon: 'document-lock-outline',
      onPress: reveal(() => openPage(PRIVACY_URL))
    },
    {
      key: 'licences',
      label: t('licences'),
      section: t('settings_help_section'),
      icon: 'document-text-outline',
      terms: 'licenses open source',
      onPress: reveal(() => openPage(LICENCES_URL))
    },
    {
      key: 'bug',
      label: t('bug_report'),
      section: t('settings_about_section'),
      icon: 'bug-outline',
      terms: 'feedback problem',
      onPress: reveal(() => Linking.openURL(bugReportUrl()))
    }
  ]
  const q = query.trim().toLowerCase()
  const results = q
    ? entries.filter(e => [e.label, e.subtitle, e.section, e.terms].some(f => f && f.toLowerCase().includes(q)))
    : []

  const searchField = (
    <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
      <Ionicons name="search" size={16} color={colors.textSecondary} />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('settings_search')}
        placeholderTextColor={colors.textSecondary}
        style={[styles.searchInput, { color: colors.textPrimary }]}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityLabel={t('settings_search')}
      />
    </View>
  )

  if (q) {
    return (
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {searchField}
        {results.length ? (
          <GroupedSection>
            {results.map((e, i) =>
              e.choice ? (
                <ChoiceRow
                  key={e.key}
                  label={e.label}
                  subtitle={e.section}
                  icon={e.icon}
                  value={e.choice.value}
                  options={e.choice.options}
                  onChange={e.choice.onChange}
                  isLast={i === results.length - 1}
                />
              ) : e.toggle ? (
                <SwitchRow
                  key={e.key}
                  label={e.label}
                  subtitle={e.section}
                  icon={e.icon}
                  value={e.toggle.value}
                  onChange={e.toggle.onChange}
                  disabled={e.toggle.disabled}
                  isLast={i === results.length - 1}
                />
              ) : (
                <ListRow
                  key={e.key}
                  label={e.label}
                  subtitle={e.section}
                  icon={e.icon}
                  onPress={e.onPress}
                  isLast={i === results.length - 1}
                />
              )
            )}
          </GroupedSection>
        ) : (
          <EmptyState compact art={<NoMatchArt />} title={t('settings_no_results', { query: query.trim() })} />
        )}
      </ScrollView>
    )
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {searchField}

      {/* ── Browser ── */}
      <GroupedSection header={t('browser')}>
        {editingHomepage ? (
          <View style={styles.homepageEdit}>
            <Text style={[styles.editLabel, { color: colors.textSecondary }]}>{t('homepage')}</Text>
            <TextInput
              style={[
                styles.homepageInput,
                { backgroundColor: colors.fill, color: colors.textPrimary }
              ]}
              value={homepageDraft}
              onChangeText={setHomepageDraft}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={saveHomepageUrl}
              placeholder={DEFAULT_HOMEPAGE_URL}
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={t('a11y_homepage_input')}
              autoFocus
            />
            <View style={styles.homepageButtons}>
              <Button
                label={t('cancel')}
                variant="secondary"
                size="medium"
                onPress={cancelHomepageEdit}
                style={styles.homepageButton}
              />
              <Button label={t('save')} size="medium" onPress={saveHomepageUrl} style={styles.homepageButton} />
            </View>
          </View>
        ) : (
          <ListRow
            label={t('homepage')}
            value={hostOf(homepageUrl)}
            icon="home-outline"
            onPress={() => setEditingHomepage(true)}
          />
        )}

        <ChoiceRow
          label={t('search_engine')}
          icon="search-outline"
          value={engineChoice.value}
          options={engineChoice.options}
          onChange={engineChoice.onChange}
        />

        <SwitchRow
          label={t('search_suggestions')}
          subtitle={t('search_suggestions_subtitle')}
          icon="sparkles-outline"
          value={prefs.searchSuggestions}
          onChange={v => browserPrefsStore.set('searchSuggestions', v)}
        />

        <SwitchRow
          label={t('new_tab_typing')}
          subtitle={t('new_tab_typing_subtitle')}
          icon="create-outline"
          value={prefs.typeOnNewTab}
          onChange={v => browserPrefsStore.set('typeOnNewTab', v)}
        />

        <ListRow
          label={t('quicklinks')}
          subtitle={t('quicklinks_subtitle')}
          icon="flash-outline"
          onPress={() => sheet.push('quicklinks')}
        />

        <ChoiceRow
          label={t('appearance')}
          icon="contrast-outline"
          value={appearanceChoice.value}
          options={appearanceChoice.options}
          onChange={appearanceChoice.onChange}
        />

        <ListRow
          label={t('address_bar_at_top')}
          icon="swap-vertical-outline"
          showChevron={false}
          isLast={!showDefaultBrowser}
          trailing={
            <ThemedSwitch
              value={uiStore.addressBarAtTop}
              onValueChange={uiStore.requestAddressBarPosition}
              accessibilityLabel={t('address_bar_at_top')}
            />
          }
        />
        {/* Android, until it is: links from other apps open here */}
        {showDefaultBrowser ? (
          <ListRow
            label={t('default_browser_title')}
            subtitle={t('default_browser_subtitle')}
            icon="globe-outline"
            onPress={() => requestDefaultBrowser()}
            isLast
          />
        ) : null}
      </GroupedSection>

      {/* ── Privacy & security ── */}
      <GroupedSection header={t('settings_privacy_section')}>
        <ListRow label={t('clear_browsing_data')} icon="trash-bin-outline" onPress={() => sheet.push('clear-data')} />
        <ListRow
          label={t('site_permissions')}
          subtitle={t('site_permissions_subtitle')}
          icon="shield-checkmark-outline"
          onPress={() => sheet.push('permissions')}
        />
        {/* Android: logins and passkeys are saved and filled by the password manager chosen in
            the system settings (modules/web-credentials) */}
        {hasWebCredentials ? (
          <ListRow
            label={t('passwords_passkeys')}
            subtitle={t('passwords_passkeys_subtitle')}
            icon="key-outline"
            onPress={() => openPasswordManagerSettings()}
          />
        ) : null}
        {canBlockContent ? (
          <SwitchRow
            label={t('block_trackers')}
            subtitle={t('block_trackers_subtitle')}
            icon="shield-half-outline"
            value={contentBlockingStore.enabled}
            onChange={v => contentBlockingStore.setEnabled(v)}
          />
        ) : null}
        <SwitchRow
          label={t('https_upgrade')}
          subtitle={t('https_upgrade_subtitle')}
          icon="lock-closed-outline"
          value={prefs.httpsUpgrade}
          onChange={v => browserPrefsStore.set('httpsUpgrade', v)}
        />
        <SwitchRow
          label={t('dangerous_sites')}
          subtitle={t('dangerous_sites_subtitle')}
          icon="warning-outline"
          value={prefs.dangerousSiteWarnings}
          onChange={setDangerous}
        />
        <SwitchRow
          label={t('block_popups')}
          icon="albums-outline"
          value={prefs.blockPopups}
          onChange={v => browserPrefsStore.set('blockPopups', v)}
        />
        <SwitchRow
          label={t('private_close_on_leave')}
          icon="eye-off-outline"
          value={prefs.closePrivateOnLeave}
          onChange={v => browserPrefsStore.set('closePrivateOnLeave', v)}
        />
        <SwitchRow
          label={t('private_lock')}
          subtitle={t('private_lock_subtitle')}
          icon="lock-closed-outline"
          value={prefs.lockPrivateTabs}
          disabled={prefs.closePrivateOnLeave}
          onChange={async v => {
            if (v && !(await LocalAuthentication.hasHardwareAsync())) {
              showToast(t('private_lock_unavailable'), { type: 'error' })
              return
            }
            browserPrefsStore.set('lockPrivateTabs', v)
          }}
          isLast
        />
      </GroupedSection>

      {/* ── Security ── app-wide: the same for every profile */}
      <GroupedSection header={t('settings_security_section')}>
        <SwitchRow
          label={t('app_lock')}
          subtitle={t('app_lock_subtitle')}
          icon="finger-print-outline"
          value={securityStore.appLockEnabled}
          disabled={securityStore.authInFlight}
          onChange={v => void setAppLock(v)}
        />
        {securityStore.appLockEnabled ? (
          <ChoiceRow
            label={t('app_lock_after')}
            icon="timer-outline"
            value={lockAfterChoice.value}
            options={lockAfterChoice.options}
            onChange={lockAfterChoice.onChange}
          />
        ) : null}
        <SwitchRow
          label={t('payment_auth')}
          subtitle={t('payment_auth_subtitle')}
          icon="card-outline"
          value={securityStore.paymentAuthEnabled}
          disabled={securityStore.authInFlight}
          onChange={v => void setPaymentAuth(v)}
        />
        {securityStore.paymentAuthEnabled ? (
          <ChoiceRow
            label={t('payment_auth_over')}
            icon="cash-outline"
            value={payAuthChoice.value}
            options={payAuthChoice.options}
            onChange={payAuthChoice.onChange}
          />
        ) : null}
        <SwitchRow
          label={t('hide_in_app_switcher')}
          subtitle={t('hide_in_app_switcher_subtitle')}
          icon="apps-outline"
          value={securityStore.hideInAppSwitcher}
          onChange={v => securityStore.setHideInAppSwitcher(v)}
          isLast
        />
      </GroupedSection>

      {/* ── Wallet ── the active profile's own settings */}
      <GroupedSection header={t('wallet')}>
        <ListRow
          label={profileSettingsTitle}
          subtitle={t('profile_settings_row_subtitle')}
          icon="wallet-outline"
          onPress={() => openWalletSettings()}
          isLast
        />
      </GroupedSection>

      {/* ── Tabs ── */}
      <GroupedSection header={t('tabs')}>
        <ChoiceRow
          label={t('close_inactive_tabs')}
          icon="hourglass-outline"
          value={inactiveChoice.value}
          options={inactiveChoice.options}
          onChange={inactiveChoice.onChange}
        />
        <ChoiceRow
          label={t('tabsv2_inactive_setting')}
          icon="archive-outline"
          value={inactiveFoldChoice.value}
          options={inactiveFoldChoice.options}
          onChange={inactiveFoldChoice.onChange}
          isLast
        />
      </GroupedSection>

      {/* ── Content ── */}
      <GroupedSection header={t('settings_content_section')}>
        <ListRow
          label={t('default_text_size')}
          icon="text-outline"
          showChevron={false}
          trailing={
            <View style={styles.stepper}>
              <TouchableOpacity
                onPress={() => textSizeStore.stepDefault(-1)}
                style={[styles.stepButton, { backgroundColor: colors.fill }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_smaller')}
              >
                <Text style={[styles.stepSmall, { color: colors.textPrimary }]}>A</Text>
              </TouchableOpacity>
              <Text style={[styles.stepValue, { color: colors.textPrimary }]} accessibilityLiveRegion="polite">
                {textSizeStore.defaultPercent}%
              </Text>
              <TouchableOpacity
                onPress={() => textSizeStore.stepDefault(1)}
                style={[styles.stepButton, { backgroundColor: colors.fill }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_larger')}
              >
                <Text style={[styles.stepLarge, { color: colors.textPrimary }]}>A</Text>
              </TouchableOpacity>
            </View>
          }
        />
        <SwitchRow
          label={t('autoplay_media')}
          icon="play-circle-outline"
          value={prefs.autoplayMedia}
          onChange={v => browserPrefsStore.set('autoplayMedia', v)}
        />
        <SwitchRow
          label={t('background_play')}
          subtitle={t('background_play_subtitle')}
          icon="musical-notes-outline"
          value={prefs.backgroundPlay}
          onChange={v => browserPrefsStore.set('backgroundPlay', v)}
          isLast={!features.darkPages}
        />
        {features.darkPages ? (
          <SwitchRow
            label={t('dark_pages')}
            subtitle={t('dark_pages_subtitle')}
            icon="moon-outline"
            value={prefs.darkPages}
            onChange={v => browserPrefsStore.set('darkPages', v)}
            isLast
          />
        ) : null}
      </GroupedSection>

      {/* ── Language ── */}
      <GroupedSection header={t('settings_language_section')}>
        <ChoiceRow
          label={t('app_language')}
          icon="language-outline"
          value={languageChoice.value}
          options={languageChoice.options}
          onChange={languageChoice.onChange}
          isLast
        />
      </GroupedSection>

      {/* ── Default browser (Android; iOS needs Apple's web-browser entitlement first) ── */}
      {Platform.OS === 'android' ? (
        <GroupedSection>
          <ListRow
            label={t('default_browser')}
            icon="globe-outline"
            onPress={() =>
              Linking.sendIntent('android.settings.MANAGE_DEFAULT_APPS_SETTINGS').catch(() => Linking.openSettings())
            }
            isLast
          />
        </GroupedSection>
      ) : null}

      {/* ── Help & legal ── */}
      <GroupedSection header={t('settings_help_section')}>
        <ListRow label={t('help')} icon="help-circle-outline" onPress={() => openPage(HELP_URL)} />
        <ListRow
          label={t('take_the_tour')}
          icon="sparkles-outline"
          onPress={() => {
            sheet.close()
            onboardingStore.replay()
          }}
        />
        <ListRow label={t('privacy_policy')} icon="document-lock-outline" onPress={() => openPage(PRIVACY_URL)} />
        <ListRow label={t('licences')} icon="document-text-outline" onPress={() => openPage(LICENCES_URL)} isLast />
      </GroupedSection>

      {/* ── About ── */}
      <GroupedSection header={t('settings_about_section')}>
        <ListRow label={t('app_version')} value={packageJson.version} icon="information-circle-outline" />
        <ListRow label={t('wset_logs_title')} icon="terminal-outline" onPress={() => openWalletSettings(WALLET_SETTINGS_ROUTES.logs)} />
        <ListRow label={t('bug_report')} icon="bug-outline" onPress={() => Linking.openURL(bugReportUrl())} isLast />
      </GroupedSection>
    </ScrollView>
  )
}

export const BrowserSettings = observer(BrowserSettingsBase)

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl
  },
  homepageEdit: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md
  },
  editLabel: {
    ...typography.footnote,
    marginBottom: spacing.sm
  },
  homepageInput: {
    ...typography.body,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm
  },
  homepageButtons: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  homepageButton: { flex: 1 },
  engineOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: spacing.md,
    paddingLeft: spacing.xxl + spacing.md,
    paddingRight: spacing.md
  },
  engineLabel: {
    ...typography.subhead,
    flex: 1
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radii.md
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: {
    width: 40,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepSmall: { fontSize: 13, fontWeight: '600' },
  stepLarge: { fontSize: 19, fontWeight: '600' },
  stepValue: { ...typography.subhead, minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'] }
})
