/**
 * "See what to check", from Couldn't copy your wallet (app/auth/copy-from-desktop.tsx): what
 * usually stops this phone from finding the computer, in the order worth checking. The copy only
 * works between two devices on the same link (docs/copy-to-phone.md §4.2), so these are about
 * the network: the same Wi-Fi, iOS's Local Network permission, a VPN, the computer's firewall,
 * Wi-Fi that keeps devices apart, an old code, an old app.
 */
import React from 'react'
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { BalancedText } from '@/components/ui/BalancedText'

type Tip = { key: string, icon: keyof typeof Ionicons.glyphMap }

const TIPS: Tip[] = [
  { key: 'wifi', icon: 'wifi-outline' },
  ...(Platform.OS === 'ios' ? [{ key: 'local', icon: 'shield-checkmark-outline' } as Tip] : []),
  { key: 'vpn', icon: 'globe-outline' },
  { key: 'firewall', icon: 'laptop-outline' },
  { key: 'code', icon: 'qr-code-outline' },
  { key: 'public', icon: 'cafe-outline' },
  { key: 'update', icon: 'refresh-outline' },
]

export function CopyHelpSheet({ visible, onClose, onTryAgain }: { visible: boolean, onClose: () => void, onTryAgain: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose} title={t('copyd_help_title')} heightPercent={0.85}>
      <ScrollView contentContainerStyle={styles.body}>
        {/* the subtitle, balanced (the sheet's own description line isn't) */}
        <BalancedText style={[styles.desc, { color: colors.textSecondary }]}>{t('copyd_help_desc')}</BalancedText>
        {TIPS.map((tip, i) => (
          <View key={tip.key} style={styles.row} accessible accessibilityLabel={`${i + 1}. ${t(`copyd_help_${tip.key}_title`)}. ${t(`copyd_help_${tip.key}_body`)}`}>
            <View style={[styles.icon, { backgroundColor: colors.fillTertiary }]}>
              <Ionicons name={tip.icon} size={18} color={colors.textPrimary} />
            </View>
            <View style={styles.text}>
              <Text style={[styles.tipTitle, { color: colors.textPrimary }]}>{t(`copyd_help_${tip.key}_title`)}</Text>
              <Text style={[styles.tipBody, { color: colors.textSecondary }]}>{t(`copyd_help_${tip.key}_body`)}</Text>
            </View>
          </View>
        ))}
        <View style={styles.actions}>
          <Button label={t('copyd_try_again')} onPress={onTryAgain} haptic="tap" />
        </View>
      </ScrollView>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  desc: { ...typography.subhead, textAlign: 'center', marginBottom: spacing.xs },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  icon: { width: 36, height: 36, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  tipTitle: { ...typography.headline },
  tipBody: { ...typography.subhead },
  actions: { marginTop: spacing.sm },
})
