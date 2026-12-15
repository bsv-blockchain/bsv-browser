/**
 * The Wallet tab, while the wallet is a try-out wallet (desktop's components/tryout/TryOutCard.tsx):
 * what it is, and the three ways on, as choice tiles (icon, what it does, one line on what
 * happens), the recommended one first and filled:
 *
 *   real coins   Keep this wallet (back it up and check it) · Create a new wallet · I already
 *                have a wallet
 *   test coins   Get free test BSV (the faucet in a browser tab, with Get paid over it for the
 *                address) · Create a real wallet · I already have a wallet
 *
 * Leaving goes through LeaveTryOutSheet, which never strands money. Rendered through
 * WalletHomeScreen's `homeSlot`; nothing shows for a wallet that isn't a try-out wallet.
 */
import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'
import { withAlpha } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import tabStore from '@/stores/TabStore'
import { FAUCET_URL, type LeaveTarget } from '@/utils/tryOut'
import { useTryOut } from './useTryOut'
import { LeaveTryOutSheet } from './LeaveTryOutSheet'

type IconName = React.ComponentProps<typeof Ionicons>['name']

function Choice({
  icon,
  title,
  hint,
  onPress,
  primary = false,
  external = false
}: {
  icon: IconName
  title: string
  hint: string
  onPress: () => void
  primary?: boolean
  external?: boolean
}) {
  const { colors } = useTheme()
  const ink = primary ? colors.background : colors.textPrimary
  return (
    <PressableScale
      onPress={onPress}
      haptic="tap"
      style={[styles.choice, { backgroundColor: primary ? colors.textPrimary : colors.fillTertiary }]}
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={title}
      accessibilityHint={hint}
    >
      <Ionicons name={icon} size={24} color={ink} />
      <View style={styles.choiceText}>
        <Text style={[styles.choiceTitle, { color: ink }]}>{title}</Text>
        <Text style={[styles.choiceHint, { color: ink }]}>{hint}</Text>
      </View>
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={16} color={ink} style={styles.arrow} />
    </PressableScale>
  )
}

/** "Try-out" or "Test coins", in desktop's TryOutChip look (warning ink on a soft warning fill). */
export function TryOutChip({ testCoins }: { testCoins: boolean }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <View style={[styles.chip, { backgroundColor: withAlpha(colors.warning, 0.14) }]}>
      <Text style={[styles.chipText, { color: colors.warning }]} numberOfLines={1}>
        {testCoins ? t('tryout_chip_test') : t('tryout_chip')}
      </Text>
    </View>
  )
}

function TryOutCardBase() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { tryOut, testCoins, identityKey } = useTryOut()
  const [leaving, setLeaving] = useState<LeaveTarget | null>(null)
  if (!tryOut) return null

  // Keep this wallet: the backup and its check (the recovery phrase screen's own word check).
  const keep = () => router.push('/auth/mnemonic?flow=backup' as never)
  // The faucet in a browser tab, with Get paid over it, so the address is one tap away.
  const getTestCoins = () => {
    router.dismissTo('/')
    tabStore.raiseLoadingForUrl(FAUCET_URL)
    tabStore.newTab(FAUCET_URL)
    setTimeout(() => router.push('/pay?direction=get' as never), 0)
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]} accessibilityRole="summary">
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          {t('tryout_card_title')}
        </Text>
        <TryOutChip testCoins={testCoins} />
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        {testCoins ? t('tryout_card_body_test') : t('tryout_card_body')}
      </Text>
      <View style={styles.choices}>
        {testCoins ? (
          <Choice
            primary
            external
            icon="download-outline"
            title={t('tryout_card_get_test_coins')}
            hint={t('tryout_card_get_test_coins_hint')}
            onPress={getTestCoins}
          />
        ) : (
          <Choice
            primary
            icon="shield-checkmark-outline"
            title={t('tryout_card_keep')}
            hint={t('tryout_card_keep_hint')}
            onPress={keep}
          />
        )}
        <Choice
          icon="add-circle-outline"
          title={testCoins ? t('tryout_card_create_real') : t('tryout_card_create')}
          hint={t('tryout_card_create_hint')}
          onPress={() => setLeaving('create')}
        />
        <Choice
          icon="key-outline"
          title={t('tryout_card_import')}
          hint={t('tryout_card_import_hint')}
          onPress={() => setLeaving('import')}
        />
      </View>
      <LeaveTryOutSheet
        target={leaving}
        onClose={() => setLeaving(null)}
        onKeep={keep}
        identityKey={identityKey}
        testCoins={testCoins}
      />
    </View>
  )
}

export const TryOutCard = observer(TryOutCardBase)

/** The chip beside the profile in the balance card's header strip; null when not trying out. */
export function useTryOutChipLabel(): string | null {
  const { t } = useTranslation()
  const { tryOut, testCoins } = useTryOut()
  if (!tryOut) return null
  return testCoins ? t('tryout_chip_test') : t('tryout_chip')
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: spacing.xl, marginTop: spacing.md, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  title: { ...typography.title3, fontWeight: '700', flexShrink: 1 },
  body: { ...typography.subhead },
  choices: { gap: spacing.sm, marginTop: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.lg,
    borderRadius: radii.lg
  },
  choiceText: { flex: 1, gap: 2 },
  choiceTitle: { ...typography.headline },
  choiceHint: { ...typography.footnote, opacity: 0.72 },
  arrow: { opacity: 0.7 },
  chip: { paddingHorizontal: spacing.sm, height: 22, borderRadius: radii.pill, justifyContent: 'center' },
  chipText: { ...typography.caption1, fontWeight: '600' }
})
