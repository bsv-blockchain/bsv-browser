/**
 * A short sheet after an update with the release's highlights (Raycast /
 * Revolut pattern). Shown once per version, never on a fresh install (the
 * first-run tour covers that). Bump HIGHLIGHTS when a release adds something
 * worth pointing at.
 */
import React, { useEffect, useState } from 'react'
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import packageJson from '@/package.json'
import onboardingStore from '@/stores/onboardingStore'

const KEY = 'lastSeenVersion'

const HIGHLIGHTS: { key: string; icon: React.ComponentProps<typeof Ionicons>['name']; ios?: boolean }[] = [
  { key: 'reader', icon: 'reader-outline' },
  { key: 'downloads', icon: 'download-outline' },
  { key: 'settings_search', icon: 'search-outline' },
  { key: 'trackers', icon: 'shield-half-outline', ios: true }
]

export function WhatsNew() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const seen = await AsyncStorage.getItem(KEY)
      await AsyncStorage.setItem(KEY, packageJson.version)
      // a fresh install has no record and gets the tour instead
      if (!cancelled && seen && seen !== packageJson.version && onboardingStore.done) setVisible(true)
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const items = HIGHLIGHTS.filter(h => !h.ios || Platform.OS === 'ios')

  return (
    <Sheet visible={visible} onClose={() => setVisible(false)} title={t('whats_new_title')} fitContent>
      <View style={styles.body}>
        {items.map(h => (
          <View key={h.key} style={styles.item}>
            <View style={[styles.icon, { backgroundColor: colors.surfaceSunken }]}>
              <Ionicons name={h.icon} size={22} color={colors.info} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>{t(`whats_new_${h.key}_title`)}</Text>
              <Text style={[styles.itemBody, { color: colors.textSecondary }]}>{t(`whats_new_${h.key}_body`)}</Text>
            </View>
          </View>
        ))}
        <TouchableOpacity
          onPress={() => setVisible(false)}
          style={[styles.button, { backgroundColor: colors.accent }]}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, { color: colors.textOnAccent }]}>{t('tip_got_it')}</Text>
        </TouchableOpacity>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.lg },
  item: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  icon: { width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { ...typography.headline },
  itemBody: { ...typography.subhead, marginTop: 2 },
  button: {
    marginTop: spacing.sm,
    minHeight: 50,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonText: { ...typography.headline }
})
