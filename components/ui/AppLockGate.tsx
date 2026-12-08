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
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AppState,
  type AppStateStatus,
  Image,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View
} from 'react-native'
import { FullWindowOverlay } from 'react-native-screens'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import securityStore from '@/stores/securityStore'
import { shouldLockOnResume } from '@/utils/appLockTiming'
import { effectiveAppLockTimeout, loadProfileSettings, readProfileOverrides } from '@/utils/profileSettings'
import { getActiveProfile } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { setRecentsHidden } from '@/modules/secure-surface'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

const logo = require('@/assets/images/icon.png')

/** Lets the app finish becoming active before the system prompt goes up. */
const PROMPT_DELAY_MS = 250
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
  const { t } = useTranslation()
  const [covered, setCovered] = useState(false)
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState)
  const backgroundedAt = useRef<number | null>(null)
  const prompted = useRef(false)

  const unlock = useCallback(async () => {
    prompted.current = true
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
        <View style={fill} accessibilityViewIsModal>
          <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('app_locked_title')}
          </Text>
          <Button label={t('app_unlock')} icon="lock-open-outline" onPress={unlock} style={styles.button} />
        </View>
      </Shield>
    )
  }

  if (covered) {
    return (
      <Shield>
        <View style={fill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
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
  logo: {
    width: 88,
    height: 88,
    borderRadius: 20
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: spacing.xl,
    textAlign: 'center'
  },
  button: {
    marginTop: spacing.xl
  }
})
