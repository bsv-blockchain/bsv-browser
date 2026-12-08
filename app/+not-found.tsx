import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View, Text, StyleSheet } from 'react-native'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

export default function NotFound() {
  const { t } = useTranslation()
  const { colors } = useTheme()

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t('page_not_found')}
      </Text>
      <Button label={t('go_home')} size="medium" onPress={() => router.replace('/')} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16
  }
})
