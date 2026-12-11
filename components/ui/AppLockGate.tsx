/**
 * Settings → Security: the app lock screen and the app-switcher cover.
 *
 *   Lock   — on cold start, and on return after longer in the background than
 *            "Lock after", an opaque screen asks for Face ID / Touch ID /
 *            passcode. Nothing underneath shows or takes touches.
 *   Cover  — while the app is inactive or in the background (iOS), an opaque
 *            screen with the logo, so the app-switcher snapshot shows nothing.
 *            Android hides the Recents thumbnail natively instead (API 33+).
 *
 * The system auth prompt makes the app 'inactive' on iOS (and the Android
 * passcode screen is another activity, so 'background'): those transitions are
 * ignored while securityStore.authInFlight, so unlocking never re-locks.
 *
 * Rendered above everything: a FullWindowOverlay on iOS (above open RN modals),
 * a Modal on Android (a dialog window above the app's own).
 */
import { getUnlockState } from '@bsv/expo-wallet-toolbox/core/services/secrets/kek'
import { useWalletManagers } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { BalancedText } from '@/components/ui/BalancedText'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AppState,
  type AppStateStatus,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View
} from 'react-native'
import { FullWindowOverlay } from 'react-native-screens'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { PROFILE_COLORS } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { ProfileWash } from '@/components/browser/HomeHero'
import securityStore from '@/stores/securityStore'
import { shouldLockOnResume } from '@/utils/appLockTiming'
import { effectiveAppLockTimeout, loadProfileSettings, readProfileOverrides } from '@/utils/profileSettings'
import { getActiveProfile, useProfileColor } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { setRecentsHidden } from '@/modules/secure-surface'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

// the launch screen's logo, so launch → lock → app reads as one sequence
const LOGO_LIGHT = require('@/assets/images/splash-logo-dark.png')
const LOGO_DARK = require('@/assets/images/splash-logo.png')

/**
 * The look shared by the lock screen and the app-switcher cover: the wallet's top gradient with
 * the profile's colour washing down, and the launch logo turning slowly in the middle (still with
 * Reduce motion).
 */
function LockBackdrop({ children }: { children?: React.ReactNode }) {
  const { colors, isDark } = useTheme()
  const reduced = useReducedMotion()
  const { activeProfile } = useWallet()
  const profileColor = PROFILE_COLORS[useProfileColor(activeProfile)]
  const spin = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    spin.value = withRepeat(withTiming(360, { duration: 9000, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(spin)
  }, [reduced, spin])
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }))
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvasBase }]}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <ProfileWash color={profileColor} isDark={isDark} height={420} />
      <View style={styles.centre} pointerEvents="none">
        <Animated.Image source={isDark ? LOGO_DARK : LOGO_LIGHT} style={[styles.logo, spinStyle]} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
      {children}
    </View>
  )
}

/** Lets the app finish becoming active before the system prompt goes up. */
const PROMPT_DELAY_MS = 250
/** How long the lock waits for the wallet's own unlock to settle before asking itself */
const WALLET_UNLOCK_WAIT_MS = 30000

/**
 * Resolves once the wallet's key unlock isn't in progress. 'unlocked' only when this wait saw the
 * unlock happen (unlocking, then released) under the biometric policy: the fingerprint just passed.
 * A key that was already released (any resume) or isn't biometric-protected never counts. While the
 * wallet is starting but hasn't asked yet (its key still plain 'locked'), it waits too, so the two
 * prompts can't overlap.
 */
function waitForWalletUnlock(walletStarting: () => boolean): Promise<'unlocked' | 'other'> {
  return new Promise(resolve => {
    const startedAt = Date.now()
    let sawUnlocking = false
    const check = () => {
      const state = getUnlockState()
      if (state.status === 'unlocking') sawUnlocking = true
      if (state.status === 'unlocked') {
        return resolve(sawUnlocking && 'policy' in state && state.policy === 'biometric' ? 'unlocked' : 'other')
      }
      const busy = state.status === 'unlocking' || (state.status === 'locked' && walletStarting())
      if (!busy || Date.now() - startedAt > WALLET_UNLOCK_WAIT_MS) return resolve('other')
      setTimeout(check, 150)
    }
    check()
  })
}

/** How long after a prompt closes before "still not active" means the person left. */
const AUTH_SETTLE_MS = 1000

function Shield({ children }: { children: React.ReactNode }) {
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{children}</FullWindowOverlay>
  }
  return (
    <Modal
      visible
      transparent={false}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      // Back does nothing while locked.
      onRequestClose={() => {}}
    >
      {children}
    </Modal>
  )
}

export const AppLockGate = observer(function AppLockGate() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { t } = useTranslation()
  const [covered, setCovered] = useState(false)
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState)
  const backgroundedAt = useRef<number | null>(null)
  const prompted = useRef(false)

  const { walletBuilding } = useWalletManagers()
  const walletBuildingRef = useRef(walletBuilding)
  useEffect(() => {
    walletBuildingRef.current = walletBuilding
  }, [walletBuilding])

  const unlock = useCallback(async () => {
    prompted.current = true
    // At launch the wallet asks for the fingerprint too, to release its key. Android shows one
    // prompt at a time, and a second one leaves the first waiting forever (the wallet then never
    // starts). So the lock waits while the wallet is unlocking; if that passed, it was you, and the
    // app opens without asking again.
    if ((await waitForWalletUnlock(() => walletBuildingRef.current)) === 'unlocked') {
      securityStore.unlock()
      return
    }
    if (await securityStore.authenticate(t('app_unlock_prompt'))) securityStore.unlock()
  }, [t])

  const onAppState = useCallback((next: AppStateStatus) => {
    setAppState(next)
    if (securityStore.authInFlight) return
    if (next === 'background' || next === 'inactive') {
      if (next === 'background' && backgroundedAt.current == null) backgroundedAt.current = Date.now()
      // Android has no 'inactive' and snapshots Recents before JS could draw; it
      // uses setRecentsHidden instead.
      if (Platform.OS === 'ios' && securityStore.hideInAppSwitcher) setCovered(true)
      prompted.current = false
      return
    }
    if (next === 'active') {
      // The open profile's own "Lock after", when it has one (Manage profiles).
      const timeout = effectiveAppLockTimeout(securityStore.appLockTimeout, readProfileOverrides(getActiveProfile()?.identityKey))
      if (shouldLockOnResume(backgroundedAt.current, Date.now(), timeout)) {
        // Locks (and ends "Until I lock" approvals) with app lock on; with it off, only the
        // approvals end: "Until I leave the app".
        if (securityStore.appLockEnabled) securityStore.lock()
        else securityStore.endSession()
      }
      backgroundedAt.current = null
      setCovered(false)
    }
  }, [])

  useEffect(() => {
    void loadProfileSettings()
    const sub = AppState.addEventListener('change', onAppState)
    return () => sub.remove()
  }, [onAppState])

  // A prompt that ended with the app still away (the person left mid-prompt):
  // apply the transition that was ignored while it was up. Waits a moment
  // first: on Android the result can arrive just before the activity resumes
  // from the passcode screen, and that must not count as leaving the app.
  const authInFlight = securityStore.authInFlight
  useEffect(() => {
    if (authInFlight) return
    const timer = setTimeout(() => {
      if (!securityStore.authInFlight && AppState.currentState !== 'active') onAppState(AppState.currentState)
    }, AUTH_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [authInFlight, onAppState])

  // Android 13+: blank Recents thumbnail when "Hide content in app switcher" is on.
  const hideInSwitcher = securityStore.hideInAppSwitcher
  const loaded = securityStore.loaded
  useEffect(() => {
    if (Platform.OS === 'android' && loaded) void setRecentsHidden(hideInSwitcher)
  }, [hideInSwitcher, loaded])

  // Ask once each time the lock screen comes up in front; the button asks again.
  const locked = securityStore.locked
  useEffect(() => {
    if (!locked) {
      prompted.current = false
      return
    }
    if (prompted.current || covered || appState !== 'active') return
    const timer = setTimeout(() => {
      if (securityStore.locked && !prompted.current && AppState.currentState === 'active') void unlock()
    }, PROMPT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [locked, covered, appState, unlock])

  const fill = [styles.fill, { backgroundColor: colors.background }]

  // Until the saved setting is read, assume locked: never flash the app first.
  if (!loaded) {
    return (
      <Shield>
        <View style={fill} />
      </Shield>
    )
  }

  if (locked) {
    return (
      <Shield>
        <LockBackdrop>
          <View style={[styles.lockContent, { paddingBottom: insets.bottom + spacing.xl }]} accessibilityViewIsModal>
            <View style={styles.words}>
              <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
                {t('app_locked_title')}
              </Text>
              <BalancedText style={[styles.body, { color: colors.textSecondary }]}>{t('app_locked_body')}</BalancedText>
            </View>
            {/* in reach of the thumb, with the way you unlock on it */}
            <Button
              label={t('app_unlock')}
              icon={Platform.OS === 'ios' ? 'scan-outline' : 'finger-print'}
              size="large"
              fullWidth
              haptic="tap"
              onPress={unlock}
            />
          </View>
        </LockBackdrop>
      </Shield>
    )
  }

  if (covered) {
    return (
      <Shield>
        <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <LockBackdrop />
        </View>
      </Shield>
    )
  }

  return null
})

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl
  },
  centre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // the launch screen's size and place, so the hand-over from launch doesn't move it
  logo: { width: 200, height: 200 },
  lockContent: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.xl
  },
  words: { alignItems: 'center', marginBottom: spacing.xxl, gap: spacing.sm },
  title: { ...typography.title2, fontWeight: '700', textAlign: 'center' },
  body: { ...typography.subhead, textAlign: 'center', maxWidth: 320 }
})
