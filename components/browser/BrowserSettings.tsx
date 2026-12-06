/**
 * Menu → Settings: the browser's own settings, in one place.
 *
 *   Browser            — homepage, search engine, appearance, address bar position
 *   Privacy & security — clear data, site permissions, pop-ups, private tabs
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
import textSizeStore from '@/stores/textSizeStore'
import onboardingStore from '@/stores/onboardingStore'
import tabStore from '@/stores/TabStore'

const HELP_URL = 'https://mobile.bsvb.tech/support.html'
const PRIVACY_URL = 'https://mobile.bsvb.tech/privacy.html'
const LICENCES_URL = 'https://github.com/bsv-blockchain/bsv-browser/blob/master/NOTICE'

const INACTIVE_LABELS: Record<InactiveTabsAfter, string> = {
  never: 'inactive_never',
  day: 'inactive_day',
  week: 'inactive_week',
  month: 'inactive_month'
}

/** Each language in its own name, so people can find theirs whatever the app is set to. */
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  zh: '中文',
  hi: 'हिन्दी',
  es: 'Español',
  fr: 'Français',
  ar: 'العربية',
  pt: 'Português',
  bn: 'বাংলা',
  ru: 'Русский',
  id: 'Bahasa Indonesia',
  ja: '日本語',
  pl: 'Polski'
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

const APPEARANCE_MODES: AppearanceMode[] = ['system', 'light', 'dark']
const APPEARANCE_LABELS: Record<AppearanceMode, string> = {
  system: 'appearance_system',
  light: 'appearance_light',
  dark: 'appearance_dark'
}
const APPEARANCE_ICONS: Record<AppearanceMode, React.ComponentProps<typeof Ionicons>['name']> = {
  system: 'phone-portrait-outline',
  light: 'sunny-outline',
  dark: 'moon-outline'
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
  const [searchEngineExpanded, setSearchEngineExpanded] = useState(false)
  const [appearanceExpanded, setAppearanceExpanded] = useState(false)
  const [inactiveExpanded, setInactiveExpanded] = useState(false)
  const [languageExpanded, setLanguageExpanded] = useState(false)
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
    setSearchEngineExpanded(false)
    await setItem('searchEngineId', id)
  }

  const selectedEngine = SEARCH_ENGINES.find(e => e.id === searchEngineId) ?? SEARCH_ENGINES[0]

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* ── Browser ── */}
      <GroupedSection header={t('browser')}>
        {editingHomepage ? (
          <View style={styles.homepageEdit}>
            <Text style={[styles.editLabel, { color: colors.textSecondary }]}>{t('homepage')}</Text>
            <TextInput
              style={[
                styles.homepageInput,
                { backgroundColor: colors.fillTertiary, borderColor: colors.separator, color: colors.textPrimary }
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
                  {
                    backgroundColor: colors.fillTertiary,
                    borderColor: colors.separator,
                    borderWidth: StyleSheet.hairlineWidth
                  }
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

        <ListRow
          label={t('search_engine')}
          value={selectedEngine.label}
          icon="search-outline"
          chevronDown={searchEngineExpanded}
          onPress={() => setSearchEngineExpanded(prev => !prev)}
        />
        {searchEngineExpanded && (
          <View accessibilityRole="radiogroup">
            {SEARCH_ENGINES.map(engine => {
              const selected = engine.id === searchEngineId
              return (
                <TouchableOpacity
                  key={engine.id}
                  style={[
                    styles.engineOption,
                    { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }
                  ]}
                  onPress={() => selectSearchEngine(engine.id)}
                  activeOpacity={0.6}
                  accessibilityRole="radio"
                  accessibilityLabel={engine.label}
                  accessibilityState={{ checked: selected }}
                >
                  <View style={{ marginRight: spacing.sm }}>
                    <SearchEngineIcon id={engine.id} size={24} />
                  </View>
                  <Text style={[styles.engineLabel, { color: colors.textPrimary }]}>{engine.label}</Text>
                  {selected && <Ionicons name="checkmark" size={18} color={colors.info} />}
                </TouchableOpacity>
              )
            })}
          </View>
        )}

        <ListRow
          label={t('quicklinks')}
          subtitle={t('quicklinks_subtitle')}
          icon="flash-outline"
          onPress={() => sheet.push('quicklinks')}
        />

        <ListRow
          label={t('appearance')}
          value={t(APPEARANCE_LABELS[appearanceStore.mode])}
          icon="contrast-outline"
          chevronDown={appearanceExpanded}
          onPress={() => setAppearanceExpanded(prev => !prev)}
        />
        {appearanceExpanded && (
          <View accessibilityRole="radiogroup">
            {APPEARANCE_MODES.map(mode => {
              const selected = appearanceStore.mode === mode
              return (
                <TouchableOpacity
                  key={mode}
                  style={[
                    styles.engineOption,
                    { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }
                  ]}
                  onPress={() => {
                    appearanceStore.setMode(mode)
                    setAppearanceExpanded(false)
                  }}
                  activeOpacity={0.6}
                  accessibilityRole="radio"
                  accessibilityLabel={t(APPEARANCE_LABELS[mode])}
                  accessibilityState={{ checked: selected }}
                >
                  <Ionicons
                    name={APPEARANCE_ICONS[mode]}
                    size={18}
                    color={colors.textSecondary}
                    style={{ marginRight: spacing.sm }}
                  />
                  <Text style={[styles.engineLabel, { color: colors.textPrimary }]}>{t(APPEARANCE_LABELS[mode])}</Text>
                  {selected && <Ionicons name="checkmark" size={18} color={colors.info} />}
                </TouchableOpacity>
              )
            })}
          </View>
        )}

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

      {/* ── Tabs ── */}
      <GroupedSection header={t('tabs')}>
        <ListRow
          label={t('close_inactive_tabs')}
          value={t(INACTIVE_LABELS[prefs.closeInactiveTabs])}
          icon="hourglass-outline"
          chevronDown={inactiveExpanded}
          onPress={() => setInactiveExpanded(v => !v)}
          isLast={!inactiveExpanded}
        />
        {inactiveExpanded && (
          <View accessibilityRole="radiogroup">
            {(Object.keys(INACTIVE_LABELS) as InactiveTabsAfter[]).map(key => {
              const selected = prefs.closeInactiveTabs === key
              return (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.engineOption,
                    { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }
                  ]}
                  onPress={() => {
                    browserPrefsStore.set('closeInactiveTabs', key)
                    setInactiveExpanded(false)
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <Text style={[styles.engineLabel, { color: colors.textPrimary }]}>{t(INACTIVE_LABELS[key])}</Text>
                  {selected && <Ionicons name="checkmark" size={18} color={colors.info} />}
                </TouchableOpacity>
              )
            })}
          </View>
        )}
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
                style={[styles.stepButton, { borderColor: colors.separator }]}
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
                style={[styles.stepButton, { borderColor: colors.separator }]}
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
        <ListRow
          label={t('app_language')}
          value={LANGUAGE_NAMES[currentLanguage] ?? currentLanguage}
          icon="language-outline"
          chevronDown={languageExpanded}
          onPress={() => setLanguageExpanded(v => !v)}
          isLast={!languageExpanded}
        />
        {languageExpanded && (
          <View accessibilityRole="radiogroup">
            {Object.entries(LANGUAGE_NAMES).map(([code, name]) => {
              const selected = currentLanguage === code
              return (
                <TouchableOpacity
                  key={code}
                  style={[
                    styles.engineOption,
                    { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }
                  ]}
                  onPress={() => {
                    setCurrentLanguage(code)
                    setLanguageExpanded(false)
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLanguage={code}
                >
                  <Text style={[styles.engineLabel, { color: colors.textPrimary }]}>{name}</Text>
                  {selected && <Ionicons name="checkmark" size={18} color={colors.info} />}
                </TouchableOpacity>
              )
            })}
          </View>
        )}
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
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent'
  },
  editLabel: {
    ...typography.footnote,
    marginBottom: spacing.sm
  },
  homepageInput: {
    ...typography.body,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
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
    borderRadius: radii.sm,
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
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: {
    width: 40,
    height: 34,
    borderRadius: radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepSmall: { fontSize: 13, fontWeight: '600' },
  stepLarge: { fontSize: 19, fontWeight: '600' },
  stepValue: { ...typography.subhead, minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'] }
})
