import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'

interface Web3BenefitsModalProps {
  visible: boolean
  onDismiss: () => void
  onContinueWithoutLogin: () => void
  onGoToLogin: () => void
}

const Web3BenefitsModal: React.FC<Web3BenefitsModalProps> = ({
  visible,
  onDismiss,
  onContinueWithoutLogin,
  onGoToLogin
}) => {
  const { colors } = useTheme()
  const { t } = useTranslation()

  const benefits = ['web3_benefit_pay', 'web3_benefit_signin'] as const

  return (
    <Sheet visible={visible} onClose={onDismiss} title={t('web3_benefits_title')} fitContent>
      {/* Content */}
      <View style={styles.content}>
        <Text style={[styles.intro, { color: colors.textPrimary }]}>{t('web3_benefits_intro')}</Text>

        <View accessibilityRole="list">
          {benefits.map(key => (
            <View key={key} style={styles.benefitRow}>
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={colors.success}
                style={styles.benefitIcon}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              <Text style={[styles.benefitText, { color: colors.textPrimary }]}>{t(key)}</Text>
            </View>
          ))}
        </View>
      </View>

      <Text style={[styles.cta, { color: colors.textSecondary }]}>{t('web3_benefits_later')}</Text>

      {/* Action Buttons */}
      <View style={styles.buttonContainer}>
        <PressableScale
          haptic="confirm"
          style={[styles.primaryButton, { backgroundColor: colors.accent }]}
          onPress={onGoToLogin}
        >
          <Text style={[styles.primaryButtonText, { color: colors.textOnAccent }]}>{t('web3_setup_wallet')}</Text>
        </PressableScale>

        <PressableScale
          style={[styles.secondaryButton, { borderColor: colors.separator }]}
          onPress={onContinueWithoutLogin}
        >
          <Text style={[styles.secondaryButtonText, { color: colors.textSecondary }]}>{t('web3_not_now')}</Text>
        </PressableScale>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm
  },
  intro: {
    ...typography.callout,
    marginBottom: spacing.lg
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.md
  },
  benefitIcon: {
    marginRight: spacing.sm,
    marginTop: 1
  },
  benefitText: {
    ...typography.body,
    flex: 1
  },
  cta: {
    ...typography.subhead,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg
  },
  buttonContainer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl
  },
  primaryButton: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xxl,
    borderRadius: radii.xl,
    alignItems: 'center',
    marginBottom: spacing.md
  },
  primaryButtonText: {
    ...typography.callout,
    fontWeight: '600'
  },
  secondaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    alignSelf: 'center',
    marginTop: spacing.sm,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth
  },
  secondaryButtonText: {
    ...typography.subhead
  }
})

export default Web3BenefitsModal
