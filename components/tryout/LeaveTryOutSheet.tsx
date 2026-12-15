/**
 * Leaving a try-out wallet for a wallet of your own (desktop's components/LeaveTryOutDialog.tsx):
 * create a new one, or use one you already have. It never strands money (utils/tryOut.ts):
 *
 *   empty (or a few sats, or test coins)   removed from this phone after one confirmation, then
 *                                          Create or Restore opens
 *   holds money, going to create           it already is a new wallet: keep it (back it up)
 *   holds money, going to your wallet      move the money to that wallet's Identifier first
 *                                          (Pay, with Max), then come back and start over
 *
 * Unlike Delete Wallet there's nothing else to confirm: an empty try-out wallet has nothing to
 * lose, and one with money is never removed from here.
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { sdk } from '@bsv/wallet-toolbox-mobile'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { SEND_MAX_VALUE } from '@bsv/expo-wallet-toolbox/ui/components/wallet/AmountInput'
import AmountDisplay from '@bsv/expo-wallet-toolbox/ui/components/wallet/AmountDisplay'
import { IDENTITY_KEY_RE, leaveTryOutPlan, moveMoneyPath, type LeaveTarget } from '@/utils/tryOut'
import tryOutStore from '@/stores/tryOutStore'

export interface LeaveTryOutSheetProps {
  target: LeaveTarget | null
  onClose: () => void
  /** "Keep this wallet": back it up */
  onKeep: () => void
  identityKey: string | undefined
  testCoins: boolean
}

export function LeaveTryOutSheet({ target, onClose, onKeep, identityKey, testCoins }: LeaveTryOutSheetProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { managers, adminOriginator, profiles, logout } = useWallet()
  /** the balance, read for one opening of the sheet (null while reading, or when it couldn't be read) */
  const [read, setRead] = useState<{ target: LeaveTarget; balance: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [destination, setDestination] = useState('')
  const open = target !== null

  useEffect(() => {
    const wallet = managers.permissionsManager
    if (!target || !wallet) return
    let alive = true
    wallet
      .listOutputs({ basket: sdk.specOpWalletBalance }, adminOriginator)
      .then(result => {
        if (alive) setRead({ target, balance: result.totalOutputs ?? 0 })
      })
      .catch(() => {
        // unknown is not empty: it stays "checking", and nothing can be removed
      })
    return () => {
      alive = false
    }
  }, [target, managers.permissionsManager, adminOriginator])
  const balance = read && read.target === target ? read.balance : null

  /** Closing forgets this opening: the next one reads the balance again. */
  const close = () => {
    if (busy) return
    setRead(null)
    setError('')
    setDestination('')
    onClose()
  }

  const otherProfiles = profiles.filter(p => p.index !== 0 && !p.deleted).length
  const plan = leaveTryOutPlan({ balance, testCoins, otherProfiles, target: target ?? undefined })

  const startOver = async () => {
    if (busy || plan.kind !== 'remove') return
    setBusy(true)
    setError('')
    try {
      const erased = await logout()
      if (!erased) throw new Error('not erased')
      if (identityKey) await tryOutStore.clear(identityKey)
      close()
      // logout lands on the Browser; Create or Restore opens over it
      router.push((target === 'import' ? '/auth/mnemonic?flow=import' : '/auth/mnemonic') as never)
    } catch {
      setError(t('tryout_leave_failed'))
    } finally {
      setBusy(false)
    }
  }

  const moveMoney = () => {
    const path = moveMoneyPath(destination, SEND_MAX_VALUE)
    if (!path) return
    close()
    router.push(path as never)
  }

  const title =
    target === 'create' ? t('tryout_leave_create_title') : target === 'import' ? t('tryout_leave_import_title') : t('tryout_leave_title')
  const body =
    plan.kind === 'checking'
      ? t('tryout_leave_checking')
      : plan.kind === 'move'
        ? t('tryout_leave_move_body_plain')
        : plan.kind === 'keep'
          ? plan.reason === 'profiles'
            ? t('tryout_leave_profiles_body')
            : t('tryout_leave_keep_body')
          : testCoins
            ? t('tryout_leave_test_body')
            : target === 'create'
              ? t('tryout_leave_create_body')
              : target === 'import'
                ? t('tryout_leave_import_body')
                : t('tryout_leave_body')
  const destinationOk = IDENTITY_KEY_RE.test(destination.trim())

  return (
    <Sheet visible={open} onClose={close} fitContent>
      <View style={styles.body}>
        <Ionicons name="refresh-outline" size={36} color={colors.textSecondary} style={styles.icon} />
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          {title}
        </Text>
        <Text style={[styles.text, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
          {body}
        </Text>
        {(plan.kind === 'keep' || plan.kind === 'move') && plan.balance > 0 ? (
          <View style={[styles.note, { backgroundColor: colors.fillTertiary }]}>
            <Ionicons name="warning-outline" size={18} color={colors.warning} />
            <Text style={[styles.noteText, { color: colors.textPrimary }]}>
              {t('tryout_leave_funded_amount')} <AmountDisplay>{plan.balance}</AmountDisplay>
            </Text>
          </View>
        ) : null}
        {plan.kind === 'remove' && plan.leftover > 0 ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            {t('tryout_leave_leftover')} <AmountDisplay>{plan.leftover}</AmountDisplay>
          </Text>
        ) : null}
        {plan.kind === 'move' ? (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('tryout_leave_identity_label')}</Text>
            <TextInput
              value={destination}
              onChangeText={setDestination}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              style={[
                styles.input,
                {
                  backgroundColor: colors.fill,
                  color: colors.textPrimary,
                  borderColor: destination.trim() && !destinationOk ? colors.error : 'transparent'
                }
              ]}
              accessibilityLabel={t('tryout_leave_identity_label')}
              accessibilityHint={t('tryout_leave_identity_hint')}
            />
            <Text style={[styles.caption, { color: colors.textSecondary, textAlign: 'left' }]}>
              {t('tryout_leave_identity_hint')}
            </Text>
          </View>
        ) : null}
        {error ? <Text style={[styles.caption, { color: colors.error }]}>{error}</Text> : null}

        <View style={styles.actions}>
          {plan.kind === 'move' ? (
            <Button label={t('tryout_leave_move')} onPress={moveMoney} disabled={!destinationOk} fullWidth />
          ) : plan.kind === 'keep' ? (
            <Button
              label={t('tryout_leave_keep')}
              onPress={() => {
                close()
                onKeep()
              }}
              fullWidth
            />
          ) : (
            <Button
              label={
                busy
                  ? t('tryout_leave_busy')
                  : target === 'create'
                    ? t('tryout_leave_create_confirm')
                    : target === 'import'
                      ? t('tryout_leave_import_confirm')
                      : t('tryout_leave_confirm')
              }
              onPress={() => void startOver()}
              disabled={busy || plan.kind !== 'remove'}
              loading={busy}
              fullWidth
            />
          )}
          <Button label={t('tryout_leave_cancel')} variant="secondary" onPress={close} disabled={busy} fullWidth />
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, alignItems: 'center', gap: spacing.md },
  icon: { marginTop: spacing.sm },
  title: { ...typography.title2, fontWeight: '700', textAlign: 'center' },
  text: { ...typography.subhead, textAlign: 'center' },
  note: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md
  },
  noteText: { ...typography.subhead, flex: 1 },
  caption: { ...typography.footnote, textAlign: 'center' },
  field: { alignSelf: 'stretch', gap: spacing.xs },
  label: { ...typography.footnote, fontWeight: '600' },
  input: {
    ...typography.body,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.md,
    fontVariant: ['tabular-nums']
  },
  actions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.sm }
})
