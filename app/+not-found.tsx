import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'

export default function NotFound() {
  const { t } = useTranslation()
  const { colors } = useTheme()

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t('page_not_found')}
      </Text>
      <TouchableOpacity
        onPress={() => router.replace('/')}
        style={[styles.button, { backgroundColor: colors.accent }]}
        accessibilityRole="button"
      >
        <Text style={[styles.buttonText, { color: colors.textOnAccent }]}>{t('go_home')}</Text>
      </TouchableOpacity>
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
  },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 8
  },
  buttonText: {
    fontWeight: '600'
  }
})
