/**
 * The one screen every profile switch shows, whatever started it: the profile button's
 * switcher, "Switch to …" in search, Add profile, or removing a profile. It reads
 * WalletContext.profileSwitch, so the from and to profiles are always the right ones.
 *
 * Tearing one wallet down and building the next takes a moment, and the old wallet must not sit
 * there looking live meanwhile, so this covers the whole app. It stays up for at least MIN_MS,
 * enough for one beat of the illustration, so a quick switch reads as a deliberate step
 * instead of a flash. Once it has faded, a toast says which profile is open ("Switched to …").
 */
import React, { useEffect, useRef, useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { useWallet, type ProfileSwitchInfo } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileColorOf } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ProfileSwitchArt, type ArtProfile } from '@/components/art/ProfileSwitchArt'

/** The shortest time the cover shows: one beat of the illustration and a little. */
const MIN_MS = 1500
/** The Modal's fade, so the "Switched to …" toast lands on the new profile, not under the cover. */
const FADE_MS = 300

export function ProfileSwitchCover() {
  const { profileSwitch, profiles, activeProfile, walletBuilt } = useWallet()
  const { colors } = useTheme()
  const { t } = useTranslation()

  // what's on screen: the running switch, held a little past its end until MIN_MS has passed
  const [shown, setShown] = useState<ProfileSwitchInfo | null>(null)
  const [seen, setSeen] = useState<ProfileSwitchInfo | null>(null)
  if (profileSwitch !== seen) {
    // a new or updated switch shows at once (adjusting state while rendering, as React suggests)
    setSeen(profileSwitch)
    if (profileSwitch) setShown(profileSwitch)
  }
  const startedAt = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (profileSwitch && !startedAt.current) startedAt.current = Date.now()
  }, [profileSwitch])

  // the wallet as it is now, read by the timer when the cover goes
  const latest = useRef({ active: activeProfile, built: walletBuilt, profiles })
  useEffect(() => {
    latest.current = { active: activeProfile, built: walletBuilt, profiles }
  }, [activeProfile, walletBuilt, profiles])

  // the switch has ended: go once MIN_MS has passed, then say where you are
  useEffect(() => {
    if (profileSwitch || !shown) return
    const done = shown
    const wait = Math.max(0, MIN_MS - (Date.now() - startedAt.current))
    const id = setTimeout(() => {
      startedAt.current = 0
      setShown(null)
      // As desktop: once the cover has gone, say which profile is open (a failure has its own toast)
      const landed = done.kind !== 'remove' ? done.to : null
      const now = latest.current
      if (landed !== null && now.active === landed && now.built) {
        const record = now.profiles[landed] ?? { index: landed }
        // not cleared by this effect: hiding the cover re-runs it, and the toast must still come
        toastTimer.current = setTimeout(
          () => showToast(t('profiles_switched_toast', { name: profileLabel(record, t) }), { type: 'success' }),
          FADE_MS
        )
      }
    }, wait)
    return () => clearTimeout(id)
  }, [profileSwitch, shown, t])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  if (!shown) return null

  const artProfile = (index: number): ArtProfile => {
    // an added profile has no record until it's appended: the default name for its index
    const record = profiles[index] ?? { index }
    return { name: profileLabel(record, t), color: profileColorOf(profiles[index]) }
  }
  // Add knows its new profile's index once it's appended; until then it's the next one
  const toIndex = shown.kind === 'remove' ? null : (shown.to ?? profiles.length)
  const from = artProfile(shown.from)
  const to = toIndex === null ? null : artProfile(toIndex)

  const title =
    shown.kind === 'remove'
      ? t('profile_removing', { profile: from.name })
      : t('profile_switching', { profile: to?.name ?? '' })

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
      <View
        testID="profile-switch-cover"
        style={[styles.cover, { backgroundColor: colors.background }]}
        accessibilityViewIsModal
      >
        <ProfileSwitchArt from={from} to={to} />
        <Animated.View entering={FadeIn.duration(240).delay(120)} style={styles.words}>
          <Text
            style={[styles.title, { color: colors.textPrimary }]}
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
          >
            {title}
          </Text>
          {shown.kind !== 'remove' ? (
            <Text style={[styles.body, { color: colors.textSecondary }]}>{t('profile_switching_body')}</Text>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    gap: spacing.xl
  },
  words: { alignItems: 'center', gap: spacing.sm },
  title: { ...typography.title3, textAlign: 'center' },
  body: { ...typography.subhead, textAlign: 'center', maxWidth: 300 }
})
