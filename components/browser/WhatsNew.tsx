/**
 * A short sheet after an update with the release's highlights (Raycast /
 * Revolut pattern). Shown once per version, never on a fresh install (the
 * first-run tour covers that). Bump HIGHLIGHTS when a release adds something
 * worth pointing at.
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import packageJson from '@/package.json'
import onboardingStore from '@/stores/onboardingStore'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { features, type FeatureName } from '@/shared/features'

const KEY = 'lastSeenVersion'

// `feature`: shown only where that feature is on (shared/features.ts)
const HIGHLIGHTS: { key: string; icon: React.ComponentProps<typeof Ionicons>['name']; feature?: FeatureName }[] = [
  { key: 'reader', icon: 'reader-outline' },
  { key: 'downloads', icon: 'download-outline' },
  { key: 'settings_search', icon: 'search-outline' },
  { key: 'trackers', icon: 'shield-half-outline', feature: 'trackerBlocking' }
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

  const items = HIGHLIGHTS.filter(h => !h.feature || features[h.feature])

  return (
    <Sheet visible={visible} onClose={() => setVisible(false)} title={t('whats_new_title')} fitContent>
      <View style={styles.body}>
        {items.map(h => (
          <View key={h.key} style={styles.item}>
            <View style={styles.icon}>
              <Ionicons name={h.icon} size={24} color={colors.textPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>{t(`whats_new_${h.key}_title`)}</Text>
              <Text style={[styles.itemBody, { color: colors.textSecondary }]}>{t(`whats_new_${h.key}_body`)}</Text>
            </View>
          </View>
        ))}
        <Button label={t('tip_got_it')} fullWidth onPress={() => setVisible(false)} style={styles.button} />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.lg },
  item: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  icon: { width: 28, alignItems: 'center', paddingTop: 1 },
  itemTitle: { ...typography.headline },
  itemBody: { ...typography.subhead, marginTop: 2 },
  button: { marginTop: spacing.sm }
})
