/**
 * First-run tour, modelled on Brave's: the logo and wordmark arrive, then one
 * screen per idea, each with a centred title, a line of copy and a dark animated demo
 * card. Four steps: Pay with a tap, Sign in without passwords, Add to your
 * Dock (home screen on Android), and Choose your search engine (applied as
 * you pick it; the address bar stays at the bottom, changeable in Settings).
 * With no wallet on the phone yet, the last step also offers desktop's "Try out BSV Browser
 * first" and "Or try with free test coins" (components/tryout/useStartTryOut).
 *
 * Shown once on a new install (stores/onboardingStore); Settings → Take the
 * tour shows it again.
 */
import React, { useEffect, useState } from 'react'
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions
} from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image as ExpoImage } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, FadeInDown, FadeOut, css, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { DEFAULT_SEARCH_ENGINE_ID, SEARCH_ENGINES } from '@/shared/constants'
import onboardingStore from '@/stores/onboardingStore'
import { EASE_OUT } from '@/components/art/motion'
import { BalancedText } from '@/components/ui/BalancedText'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { SearchEngineIcon } from '@/components/browser/SearchEngineIcon'
import { DEMO_H, DEMO_W, useDemoPalette, DockDemo, PayDemo, PreviewDemo, SignInDemo } from './OnboardingDemos'
import { router } from 'expo-router'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useStartTryOut, type TryOutKind } from '@/components/tryout/useStartTryOut'

const logo = require('@/assets/images/icon.png')

const hostOfTemplate = (template: string) => {
  try {
    return new URL(template.replace('%s', '')).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}

type Step = 'pay' | 'signin' | 'dock' | 'yours'
const STEPS: Step[] = ['pay', 'signin', 'dock', 'yours']

const letterIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 10 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }] }
})

const logoIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '60%': { opacity: 1, transform: [{ scale: 1.06 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] }
})

/** The splash: logo pops, then the wordmark writes itself in letter by letter. */
function Splash({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const word = 'BSV Browser'

  useEffect(() => {
    const id = setTimeout(onDone, reduced ? 600 : 1900)
    return () => clearTimeout(id)
  }, [onDone, reduced])

  const once = (name: ReturnType<typeof css.keyframes>, delay: number, duration = 420) =>
    reduced
      ? null
      : {
          animationName: name,
          animationDuration: duration,
          animationDelay: delay,
          animationFillMode: 'both' as const,
          animationTimingFunction: EASE_OUT
        }

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={onDone}
      style={styles.splash}
      accessibilityRole="button"
      accessibilityLabel={t('onb_welcome')}
      accessibilityHint={t('onb_continue')}
    >
      <Animated.View style={once(logoIn, 0, 520)}>
        <ExpoImage source={logo} style={styles.splashLogo} />
      </Animated.View>
      <View style={styles.wordmark}>
        {word.split('').map((ch, i) => (
          <Animated.Text
            key={i}
            allowFontScaling={false}
            style={[styles.wordmarkText, { color: colors.textPrimary }, once(letterIn, 380 + i * 45, 360)]}
          >
            {ch === ' ' ? ' ' : ch}
          </Animated.Text>
        ))}
      </View>
      <Animated.Text
        style={[
          styles.splashTagline,
          { color: colors.textSecondary },
          once(letterIn, 380 + word.length * 45 + 120, 420)
        ]}
      >
        {t('onb_welcome_body')}
      </Animated.Text>
    </TouchableOpacity>
  )
}

function OnboardingBase() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const demo = useDemoPalette()
  const insets = useSafeAreaInsets()
  const { width: windowWidth } = useWindowDimensions()
  const wide = windowWidth >= 600
  const { width } = useWindowDimensions()
  const { getItem, setItem, hasStoredIdentity } = useLocalStorage()
  const { walletBuilt } = useWallet()
  const { start: startTryOut, starting: tryOutStarting } = useStartTryOut()
  /** No wallet on this phone yet: the last step also offers to try the wallet straight away. */
  const [noWallet, setNoWallet] = useState(false)
  const [index, setIndex] = useState(-1) // -1 = splash
  const [engineId, setEngineId] = useState(DEFAULT_SEARCH_ENGINE_ID)
  const [enginePickerOpen, setEnginePickerOpen] = useState(false)
  const visible = onboardingStore.loaded && onboardingStore.visible

  // each showing starts at the splash, with the engine already chosen
  const onShow = () => {
    setIndex(-1)
    getItem('searchEngineId').then(id => id && setEngineId(id))
    hasStoredIdentity().then(
      stored => setNoWallet(!stored),
      () => setNoWallet(false)
    )
  }

  // Desktop's welcome: "Try out BSV Browser first" (a real wallet now, backed up later) or free
  // test coins. The tour ends and the Wallet opens on the new wallet (components/tryout).
  const tryOut = async (kind: TryOutKind) => {
    if (tryOutStarting) return
    const outcome = await startTryOut(kind)
    if (outcome === 'busy') return
    onboardingStore.finish()
    if (outcome === 'created') router.push('/wallet')
    else if (outcome !== 'exists') showToast(t('mnemonic_err_create'), { type: 'error' })
  }
  const offerTryOut = noWallet && !walletBuilt

  const step = index >= 0 ? STEPS[index] : null
  const isLast = index === STEPS.length - 1
  // First run: Start on the last step creates the wallet (the step explains the fingerprint prompt
  // that comes with it), then the tour ends in the browser. A dismissed prompt still ends the tour;
  // the next site connect or Pay sets the wallet up instead.
  const startWithWallet = async () => {
    if (tryOutStarting) return
    const outcome = await startTryOut('main')
    if (outcome === 'busy') return
    onboardingStore.finish()
  }
  const next = () => (isLast ? (offerTryOut ? void startWithWallet() : onboardingStore.finish()) : setIndex(i => i + 1))
  // with no wallet yet, Skip goes to the last step (the wallet and the search engine), not out
  const skip = () => (offerTryOut ? setIndex(STEPS.length - 1) : onboardingStore.finish())
  const pickEngine = (id: string) => {
    setEngineId(id)
    void setItem('searchEngineId', id)
  }

  const cardWidth = Math.min(width - spacing.xl * 2, 420)
  // the last step also holds the engine picker, so its preview is drawn a little smaller
  const scale = Math.min(step === 'yours' ? 0.85 : 1, (cardWidth - 24) / DEMO_W)
  // the demo card is dark in both themes; the app accent is near-black in light mode, so use the info blue
  const demoAccent = colors.accent
  const engine = SEARCH_ENGINES.find(e => e.id === engineId) ?? SEARCH_ENGINES[0]
  const engineLabel = engine.label
  const dockTitle = Platform.OS === 'ios' ? t('onb_dock_title') : t('onb_dock_title_android')
  const dockBody = Platform.OS === 'ios' ? t('onb_dock_body') : t('onb_dock_body_android')

  const copy: Record<Step, { title: string; body: string }> = {
    pay: { title: t('onb_pay_title'), body: t('onb_pay_body') },
    signin: { title: t('onb_signin_title'), body: t('onb_signin_body') },
    dock: { title: dockTitle, body: dockBody },
    yours: { title: t('onb_yours_title'), body: t('onb_yours_body') }
  }

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onShow={onShow}
      // Android Back steps back through the tour; from the first page it ends it, like Skip
      onRequestClose={() => (index > 0 ? setIndex(i => i - 1) : onboardingStore.finish())}
    >
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {index === -1 ? (
          <Splash onDone={() => setIndex(0)} />
        ) : step ? (
          <View
            style={[styles.flex, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]}
          >
            {/* header: skip, top right */}
            <View style={styles.header}>
              {!isLast ? (
                <Button label={t('onb_skip')} variant="plain" size="small" onPress={skip} />
              ) : null}
            </View>

            <ScrollView contentContainerStyle={[styles.body, wide && styles.bodyWide]} showsVerticalScrollIndicator={false}>
              <Animated.View key={step} entering={FadeInDown.duration(380)} exiting={FadeOut.duration(120)}>
                {/* balanced: lines of near-equal length instead of a lone last word */}
                <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
                  {copy[step].title}
                </BalancedText>
                <BalancedText style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {copy[step].body}
                </BalancedText>

                {/* the dark demo card */}
                <View
                  style={[
                    styles.card,
                    {
                      width: cardWidth,
                      backgroundColor: demo.bg,
                      borderColor: demo.cardRim,
                      boxShadow: demo.isDark
                        ? '0 18px 40px -16px rgba(0,0,0,0.45)'
                        : '0 16px 36px -18px rgba(21,24,30,0.22)'
                    }
                  ]}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <View style={{ width: DEMO_W * scale, height: DEMO_H * scale, alignSelf: 'center' }}>
                    <View
                      style={{
                        width: DEMO_W,
                        height: DEMO_H,
                        transform: [
                          { translateX: (DEMO_W * scale - DEMO_W) / 2 },
                          { translateY: (DEMO_H * scale - DEMO_H) / 2 },
                          { scale }
                        ]
                      }}
                    >
                      {step === 'pay' ? <PayDemo accent={demoAccent} /> : null}
                      {step === 'signin' ? <SignInDemo accent={demoAccent} /> : null}
                      {step === 'dock' ? <DockDemo accent={demoAccent} /> : null}
                      {step === 'yours' ? (
                        <PreviewDemo engine={engineLabel} engineId={engineId} accent={demoAccent} />
                      ) : null}
                    </View>
                  </View>
                </View>

                {step === 'yours' ? (
                  <Animated.View entering={FadeIn.duration(300)} style={styles.engineWrap}>
                    {/* the preselected engine; Change drills down into a sheet with all of them */}
                    <TouchableOpacity
                      onPress={() => setEnginePickerOpen(true)}
                      activeOpacity={0.7}
                      style={[
                        styles.engineRow,
                        { backgroundColor: colors.backgroundElevated, borderColor: colors.separator }
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('search_engine')}: ${engine.label}`}
                      accessibilityHint={t('onb_engine_change')}
                    >
                      <SearchEngineIcon id={engine.id} size={44} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.engineName, { color: colors.textPrimary }]}>{engine.label}</Text>
                        <Text style={[styles.engineHost, { color: colors.textSecondary }]}>
                          {hostOfTemplate(engine.urlTemplate)}
                        </Text>
                      </View>
                      <Text style={[styles.engineChange, { color: colors.info }]}>{t('onb_engine_change')}</Text>
                      <Ionicons name="chevron-forward" size={16} color={colors.info} />
                    </TouchableOpacity>
                  </Animated.View>
                ) : null}
              </Animated.View>
            </ScrollView>

            <View style={[styles.footer, wide && styles.footerWide]}>
              {isLast && offerTryOut ? (
                <BalancedText style={[styles.walletNote, { color: colors.textSecondary }]}>
                  {Platform.OS === 'ios' ? t('onb_wallet_note_ios') : t('onb_wallet_note')}
                </BalancedText>
              ) : null}
              <Button
                label={
                  isLast && tryOutStarting === 'main'
                    ? t('greeter_try_out_setting_up')
                    : isLast
                      ? t('onb_start')
                      : t('onb_continue')
                }
                onPress={next}
                disabled={isLast && !!tryOutStarting}
                haptic="confirm"
                fullWidth
              />
              {isLast && offerTryOut ? (
                <View style={styles.tryRow}>
                  <Button
                    label={tryOutStarting === 'test' ? t('greeter_try_test_progress') : t('greeter_try_test_coins')}
                    variant="plain"
                    size="small"
                    onPress={() => void tryOut('test')}
                    disabled={!!tryOutStarting}
                    testID="onb-try-test"
                  />
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        <Sheet
          visible={enginePickerOpen}
          onClose={() => setEnginePickerOpen(false)}
          title={t('search_engine')}
          fitContent
        >
          <View style={styles.sheetList} accessibilityRole="radiogroup">
            {SEARCH_ENGINES.map((e, i) => {
              const on = e.id === engineId
              return (
                <TouchableOpacity
                  key={e.id}
                  onPress={() => {
                    pickEngine(e.id)
                    setEnginePickerOpen(false)
                  }}
                  style={[
                    styles.sheetRow,
                    i < SEARCH_ENGINES.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.separator
                    }
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={e.label}
                >
                  <SearchEngineIcon id={e.id} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.engineName, { color: colors.textPrimary }]}>{e.label}</Text>
                    <Text style={[styles.engineHost, { color: colors.textSecondary }]}>
                      {hostOfTemplate(e.urlTemplate)}
                    </Text>
                  </View>
                  {on ? <Ionicons name="checkmark-circle" size={22} color={colors.info} /> : null}
                </TouchableOpacity>
              )
            })}
          </View>
        </Sheet>
      </View>
    </Modal>
  )
}

export const Onboarding = observer(OnboardingBase)

const styles = StyleSheet.create({
  walletNote: { ...typography.footnote, textAlign: 'center', marginBottom: spacing.md, maxWidth: 340, alignSelf: 'center' },
  root: { flex: 1 },
  flex: { flex: 1 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  splashLogo: { width: 96, height: 96, borderRadius: 22 },
  wordmark: { flexDirection: 'row', marginTop: spacing.lg },
  wordmarkText: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  splashTagline: { ...typography.body, marginTop: spacing.sm, textAlign: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.xl,
    minHeight: 44
  },
  body: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl, alignItems: 'center' },
  // display leading for the heading (~1.13), reading leading for the copy (~1.4), with a short gap
  // between them and a larger one before the card, so each pair reads as one block
  title: { fontSize: 30, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7, textAlign: 'center', maxWidth: 340 },
  subtitle: {
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: -0.2,
    marginTop: spacing.md,
    marginBottom: spacing.xxxl,
    textAlign: 'center',
    maxWidth: 330
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.lg,
    alignSelf: 'center',
    overflow: 'hidden'
  },
  engineWrap: { alignSelf: 'stretch', marginTop: spacing.xl },
  engineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 20px -12px rgba(0,0,0,0.35)'
  },
  engineName: { ...typography.headline },
  engineHost: { ...typography.footnote, marginTop: 1 },
  engineChange: { ...typography.subhead, fontWeight: '600' },
  sheetList: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
  footer: { paddingHorizontal: spacing.xl, gap: spacing.xs },
  // iPad and landscape: the page sits in the middle and the buttons keep a phone-like width
  bodyWide: { flexGrow: 1, justifyContent: 'center' },
  footerWide: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  tryRow: { alignItems: 'center', marginTop: spacing.xs }
})
