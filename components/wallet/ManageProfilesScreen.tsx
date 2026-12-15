/**
 * Manage profiles (desktop's Manage profiles, navigation/Menu.tsx): every profile in the order
 * it is listed, with up and down to reorder it and an eye to hide it or show it again. Hidden
 * profiles are left out of the profile switcher and the address bar's search; their money and
 * keys stay. Profiles come from the recovery phrase, so they are hidden here, never deleted
 * (Profile still removes an empty one). The open profile can't be hidden, and one profile always
 * stays visible.
 *
 * "This profile": the open profile can lock after a different time away than the rest of the
 * app (utils/profileSettings.ts), shown while app lock is on.
 *
 * Reached from the profile switcher's "Manage profiles" and the wallet's Settings tab.
 */
import React from 'react'
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { hitTargets, radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { setProfileLayout, useProfiles, type ProfileRecord } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import {
  arrangeProfiles,
  hideProfile,
  hideRefusal,
  isProfileHidden,
  moveProfile,
  showProfile,
  type ProfileLayout
} from '@bsv/expo-wallet-toolbox/core/profiles/profileLayout'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import ProfileAvatar from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileAvatar'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ChoiceRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceRow'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { APP_LOCK_TIMEOUT_LABELS } from '@/components/settings/useSecurityControls'
import securityStore from '@/stores/securityStore'
import { APP_LOCK_TIMEOUTS, type AppLockTimeout } from '@/utils/appLockTiming'
import { useProfileOverrides, writeProfileOverrides } from '@/utils/profileSettings'

function ManageProfilesScreenBase() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const state = useProfiles()
  const { active, profiles } = state
  const arranged = arrangeProfiles(profiles, state)
  const nameOf = (p: ProfileRecord) => profileLabel(p, t)

  const save = (next: ProfileLayout, said: string) => {
    setProfileLayout(next).then(
      () => AccessibilityInfo.announceForAccessibility(said),
      () => showToast(t('profiles_manage_failed'), { type: 'error' })
    )
  }

  const move = (p: ProfileRecord, delta: number) => {
    const next = moveProfile(state, profiles, p.index, delta, active)
    if (next === state) return
    const position = arrangeProfiles(profiles, next).findIndex(x => x.index === p.index) + 1
    save(next as ProfileLayout, t('profiles_moved_announce', { name: nameOf(p), position, count: arranged.length }))
  }

  const toggleHidden = (p: ProfileRecord) => {
    try {
      if (isProfileHidden(p, state, active)) save(showProfile(state, profiles, p.index, active), t('profiles_shown_announce', { name: nameOf(p) }))
      else save(hideProfile(state, profiles, p.index, active), t('profiles_hidden_announce', { name: nameOf(p) }))
    } catch (error) {
      const reason = (error as Error)?.message
      showToast(t(reason === 'active' ? 'profiles_hide_open' : reason === 'last' ? 'profiles_hide_last' : 'profiles_manage_failed'), {
        type: 'error'
      })
    }
  }

  // The open profile's own "Lock after".
  const openProfile = profiles[active]
  const overrides = useProfileOverrides(openProfile?.identityKey)
  const ownLock = overrides.appLockTimeout
  const lockOptions = APP_LOCK_TIMEOUTS.map(key => ({ key, label: t(APP_LOCK_TIMEOUT_LABELS[key]) }))
  const setOwnLock = (on: boolean) => {
    if (!openProfile?.identityKey) return
    void writeProfileOverrides(openProfile.identityKey, { appLockTimeout: on ? securityStore.appLockTimeout : null })
  }

  const iconButton = (
    name: React.ComponentProps<typeof Ionicons>['name'],
    label: string,
    onPress: () => void,
    disabled = false
  ) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={2}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Ionicons name={name} size={20} color={colors.textSecondary} />
    </Pressable>
  )

  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
      <WalletScreenHeader title={t('profiles_manage_title')} />
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: spacing.xl }]}>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('profiles_manage_hint')}</Text>

        <GroupedSection>
          {arranged.map((p, position) => {
            const hidden = isProfileHidden(p, state, active)
            const refusal = hidden ? null : hideRefusal(profiles, state, p.index, active)
            const name = nameOf(p)
            const isOpen = p.index === active
            return (
              <View
                key={p.index}
                testID={`manage-profile-${p.index}`}
                style={[
                  styles.row,
                  position < arranged.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.separator
                  }
                ]}
              >
                <View style={{ opacity: hidden ? 0.55 : 1 }}>
                  <ProfileAvatar index={p.index} size={36} />
                </View>
                <View style={styles.body}>
                  <Text
                    numberOfLines={1}
                    style={[styles.name, { color: hidden ? colors.textSecondary : colors.textPrimary, fontWeight: isOpen ? '600' : '500' }]}
                  >
                    {name}
                  </Text>
                  {isOpen || hidden ? (
                    <Text style={[styles.detail, { color: colors.textSecondary }]}>
                      {isOpen ? t('profiles_manage_open') : t('profiles_manage_hidden')}
                    </Text>
                  ) : null}
                </View>
                {iconButton('arrow-up', t('profiles_move_up', { name }), () => move(p, -1), position === 0)}
                {iconButton('arrow-down', t('profiles_move_down', { name }), () => move(p, 1), position === arranged.length - 1)}
                {/* The open profile and the last visible one can't be hidden: no button. */}
                {hidden || !refusal ? (
                  iconButton(
                    hidden ? 'eye-outline' : 'eye-off-outline',
                    hidden ? t('profiles_show', { name }) : t('profiles_hide', { name }),
                    () => toggleHidden(p)
                  )
                ) : (
                  <View style={styles.iconButton} />
                )}
              </View>
            )
          })}
        </GroupedSection>

        {securityStore.appLockEnabled && openProfile?.identityKey ? (
          <GroupedSection header={`${t('profiles_prefs_section')} · ${nameOf(openProfile)}`}>
            <SwitchRow
              label={t('profiles_prefs_this_only')}
              subtitle={t('profiles_prefs_autolock_hint')}
              icon="timer-outline"
              value={!!ownLock}
              onChange={setOwnLock}
              isLast={!ownLock}
            />
            {ownLock ? (
              <ChoiceRow
                label={t('app_lock_after')}
                icon="lock-closed-outline"
                value={ownLock}
                options={lockOptions}
                onChange={(key: AppLockTimeout) =>
                  void writeProfileOverrides(openProfile.identityKey!, { appLockTimeout: key })
                }
                isLast
              />
            ) : null}
          </GroupedSection>
        ) : null}

      </ScrollView>

      {/* Done stays at the bottom, where the thumb is, however short the list */}
      <View style={[styles.done, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <Button label={t('profiles_manage_done')} onPress={() => router.back()} fullWidth />
      </View>
    </View>
  )
}

export const ManageProfilesScreen = observer(ManageProfilesScreenBase)
export default ManageProfilesScreen

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: spacing.lg },
  hint: { ...typography.subhead, marginHorizontal: spacing.lg + spacing.xl, marginBottom: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: hitTargets.minimum + spacing.md,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.xl,
    paddingRight: spacing.sm
  },
  body: { flex: 1, minWidth: 0, marginLeft: spacing.xs },
  name: { ...typography.body },
  detail: { ...typography.footnote, marginTop: 1 },
  iconButton: {
    width: hitTargets.minimum,
    height: hitTargets.minimum,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scroll: { flex: 1 },
  done: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }
})
