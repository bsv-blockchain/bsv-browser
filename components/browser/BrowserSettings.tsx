/**
 * Menu → Settings: the browser's own settings, in one place.
 *
 *   Browser            — homepage, search engine, appearance, address bar position
 *   Privacy & security — clear data, site permissions, pop-ups, private tabs
 *   Security           — app lock, lock after, hide content in the app switcher
 *   Tabs / Content     — inactive tabs, default text size, autoplay
 *   Language, Wallet   — app language; a shortcut to Wallet → Settings
 *   Help & legal       — help, the tour again, privacy policy, licences
 *   About              — the app version and the bug-report link
 */
import React, { useEffect, useState } from 'react'
import {
  Keyboard,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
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
import browserPrefsStore, { type InactiveTabsAfter } from '@/stores/browserPrefsStore'
import securityStore from '@/stores/securityStore'
import { APP_LOCK_TIMEOUTS, type AppLockTimeout } from '@/utils/appLockTiming'
import { PAYMENT_AUTH_THRESHOLDS, isPaymentAuthThreshold } from '@/utils/paymentAuth'
import textSizeStore from '@/stores/textSizeStore'
import onboardingStore from '@/stores/onboardingStore'
import tabStore from '@/stores/TabStore'
import { LANGUAGE_NAMES } from '@/shared/languages'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import contentBlockingStore from '@/stores/contentBlockingStore'
import { canBlockContent } from '@/modules/key-commands'

const HELP_URL = 'https://mobile.bsvb.tech/support.html'
const PRIVACY_URL = 'https://mobile.bsvb.tech/privacy.html'
const LICENCES_URL = 'https://github.com/bsv-blockchain/bsv-browser/blob/master/NOTICE'

const INACTIVE_LABELS: Record<InactiveTabsAfter, string> = {
  never: 'inactive_never',
  day: 'inactive_day',
  week: 'inactive_week',
  month: 'inactive_month'
}

const SwitchRow = ({
  label,
  subtitle,
  icon,
  value,
  onChange,
  disabled,
  isLast
}: {
  label: string
  subtitle?: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  value: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  isLast?: boolean
}) => {
  const { colors } = useTheme()
  return (
    <ListRow
      label={label}
      subtitle={subtitle}
      icon={icon}
      showChevron={false}
      isLast={isLast}
      trailing={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.info, false: undefined }}
          accessibilityLabel={label}
        />
      }
    />
  )
}

const APP_LOCK_TIMEOUT_LABELS: Record<AppLockTimeout, string> = {
  immediately: 'app_lock_immediately',
  '1m': 'app_lock_1m',
  '5m': 'app_lock_5m',
  '15m': 'app_lock_15m'
}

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
  const lockAfterChoice = {
    value: securityStore.appLockTimeout as string,
    options: APP_LOCK_TIMEOUTS.map(key => ({ key: key as string, label: t(APP_LOCK_TIMEOUT_LABELS[key]) })),
    onChange: (key: string) => securityStore.setAppLockTimeout(key as AppLockTimeout)
  }
  const setAppLock = async (on: boolean) => {
    if (!on) {
      securityStore.disableAppLock()
      return
    }
    const result = await securityStore.enableAppLock(t('app_lock_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }
  // Face ID for payments: on, off and asking less often all need an authentication first.
  const payAuthChoice = {
    value: String(securityStore.paymentAuthThresholdSats),
    options: PAYMENT_AUTH_THRESHOLDS.map(sats => ({
      key: String(sats),
      label:
        sats === 0 ? t('payment_auth_every') : t('payment_auth_amount', { amount: sats.toLocaleString(currentLanguage) })
    })),
    onChange: (key: string) => {
      const sats = Number(key)
      if (isPaymentAuthThreshold(sats)) void securityStore.setPaymentAuthThreshold(sats, t('payment_auth_change_prompt'))
    }
  }
  const setPaymentAuth = async (on: boolean) => {
    if (!on) {
      await securityStore.disablePaymentAuth(t('payment_auth_disable_prompt'))
      return
    }
    const result = await securityStore.enablePaymentAuth(t('payment_auth_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }
  const inactiveChoice = {
    value: prefs.closeInactiveTabs as string,
    options: (Object.keys(INACTIVE_LABELS) as InactiveTabsAfter[]).map(key => ({
      key: key as string,
      label: t(INACTIVE_LABELS[key])
    })),
    onChange: (key: string) => browserPrefsStore.set('closeInactiveTabs', key as InactiveTabsAfter)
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
  const [query, setQuery] = useState('')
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
      key: 'language',
      label: t('app_language'),
      section: t('settings_language_section'),
      icon: 'language-outline',
      subtitle: LANGUAGE_NAMES[currentLanguage],
      choice: languageChoice
    },
    {
      key: 'wallet',
      label: t('wallet_settings'),
      section: t('wallet'),
      icon: 'wallet-outline',
      terms: 'currency backup network',
      onPress: reveal(() => router.push('/wallet-config'))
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
              <TouchableOpacity
                style={[
                  styles.homepageButton,
                  { backgroundColor: colors.fill }
                ]}
                onPress={cancelHomepageEdit}
                accessibilityRole="button"
              >
                <Text style={[styles.homepageButtonText, { color: colors.textPrimary }]}>{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.homepageButton, { backgroundColor: colors.accent }]}
                onPress={saveHomepageUrl}
                accessibilityRole="button"
              >
                <Text style={[styles.homepageButtonText, { color: colors.textOnAccent }]}>{t('save')}</Text>
              </TouchableOpacity>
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
          isLast
          trailing={
            <Switch
              value={uiStore.addressBarAtTop}
              onValueChange={uiStore.requestAddressBarPosition}
              trackColor={{ true: colors.info, false: undefined }}
              accessibilityLabel={t('address_bar_at_top')}
            />
          }
        />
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

      {/* ── Security ── */}
      <GroupedSection header={t('settings_security_section')}>
        <ListRow
          label={t('checkup_title')}
          subtitle={t('checkup_row_subtitle')}
          icon="shield-checkmark-outline"
          onPress={() => sheet.push('security-checkup')}
        />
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

      {/* ── Tabs ── */}
      <GroupedSection header={t('tabs')}>
        <ChoiceRow
          label={t('close_inactive_tabs')}
          icon="hourglass-outline"
          value={inactiveChoice.value}
          options={inactiveChoice.options}
          onChange={inactiveChoice.onChange}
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
          isLast
        />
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

      {/* ── Wallet ── */}
      <GroupedSection header={t('wallet')}>
        <ListRow
          label={t('wallet_settings')}
          icon="wallet-outline"
          onPress={() => router.push('/wallet-config')}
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
  homepageButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  homepageButtonText: {
    ...typography.headline
  },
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
