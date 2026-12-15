/**
 * Settings → Your devices (bsv-desktop docs/copy-to-phone.md §3): copy this wallet between this
 * phone and BSV Desktop, and the computers it was copied to or from.
 *
 * - Copy from computer: scan the code BSV Desktop shows (app/auth/copy-from-desktop). With a
 *   wallet already here it's "copy again": the same wallet's records merge in, nothing is wiped.
 * - Copy to computer: send this wallet to BSV Desktop (app/copy-to-computer).
 *
 * Recovery-phrase wallets only: the copy carries the phrase, and other wallets have none to carry.
 */
import React, { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { hasSecret } from '@bsv/expo-wallet-toolbox/core/services/secrets'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { CopyArt } from '@/components/art/CopyArt'
import { readDevices, type CopiedDevice } from '@/utils/walletCopy/devices'
import { BalancedText } from '@/components/ui/BalancedText'

/** "just now", "5 min ago", "3 days ago", in this language */
function ago (ms: number, language: string): string {
  const s = Math.round((ms - Date.now()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  if (Math.abs(s) < 60) return rtf.format(0, 'second')
  if (Math.abs(s) < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (Math.abs(s) < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}

export default function YourDevicesScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { scrolled, onScroll } = useHeaderScroll()
  const { profiles } = useWallet()
  const [hasPhrase, setHasPhrase] = useState<boolean | null>(null)
  // test builds only: preview the copy actions on a wallet without a phrase (screenshots)
  const { preview } = useLocalSearchParams<{ preview?: string }>()
  const previewing = process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1' && preview === '1'
  const [devices, setDevices] = useState<CopiedDevice[]>([])
  const walletKey = profiles.find(p => p.index === 0)?.identityKey ?? ''

  useFocusEffect(useCallback(() => {
    let alive = true
    // whether a phrase is kept here, without reading it (reading asks for Face ID)
    hasSecret('mnemonic').then(has => { if (alive) setHasPhrase(has) }).catch(() => { if (alive) setHasPhrase(false) })
    readDevices(walletKey).then(list => { if (alive) setDevices(list) })
    return () => { alive = false }
  }, [walletKey]))

  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
      <WalletScreenHeader title={t('copyd_devices_title')} scrolled={scrolled} />
      <ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + spacing.xl }]}>
        <View style={styles.art}><CopyArt mode="intro" /></View>
        <BalancedText style={[styles.intro, { color: colors.textSecondary }]}>{t('copyd_devices_intro')}</BalancedText>

        {hasPhrase === false && !previewing ? (
          <View style={[styles.note, { backgroundColor: colors.fillTertiary }]}>
            <Text style={[styles.noteText, { color: colors.textPrimary }]}>{t('copyd_devices_not_phrase')}</Text>
          </View>
        ) : hasPhrase || previewing ? (
          <GroupedSection header={t('copyd_devices_copy_section')}>
            <ListRow
              label={t('copyd_from_computer')}
              subtitle={t('copyd_from_computer_hint')}
              icon="download-outline"
              onPress={() => router.push('/auth/copy-from-desktop' as never)}
            />
            <ListRow
              label={t('copyd_to_computer')}
              subtitle={t('copyd_to_computer_hint')}
              icon="laptop-outline"
              onPress={() => router.push('/copy-to-computer' as never)}
              isLast
            />
          </GroupedSection>
        ) : null}

        {devices.length > 0 ? (
          <GroupedSection header={t('copyd_devices_list')}>
            {devices.map((d, i) => (
              <ListRow
                key={d.name}
                label={d.name}
                subtitle={t(d.direction === 'to' ? 'copyd_device_copied_to' : 'copyd_device_copied_from', { when: ago(d.lastCopiedAt, i18n.language) })}
                icon={d.platform === 'windows' || d.platform === 'linux' || d.platform === 'macos' || d.platform === 'darwin' || d.platform === 'win32' ? 'laptop-outline' : 'desktop-outline'}
                showChevron={false}
                isLast={i === devices.length - 1}
              />
            ))}
          </GroupedSection>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { paddingTop: spacing.md },
  art: { alignItems: 'center' },
  intro: { ...typography.subhead, textAlign: 'center', paddingHorizontal: spacing.xl, marginBottom: spacing.lg },
  note: { marginHorizontal: spacing.lg, borderRadius: 12, padding: spacing.lg },
  noteText: { ...typography.body },
})
