/**
 * An app's page, as the stores show one (desktop's pages/Dashboard/Apps/AppDetailsSheet.tsx):
 * the banner when the listing has one, icon, name, Verified and New, the publisher (when
 * verified) and facts, the one action (Get, or Open once the app has wallet access), then the
 * full description, screenshots, what's new and tags. Opened from a directory card on the start
 * page through the 'app-detail' sheet route; Get / Open loads the app in this tab.
 */
import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { Image as ExpoImage } from 'expo-image'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useAppTrust, VerifiedBadge } from '@bsv/expo-wallet-toolbox/ui/components/ui/AppTrustBadge'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { AppIcon } from '@/components/browser/AppDirectory'
import { categoryLabel, isNew, launchableUrl, type AppCard } from '@/utils/apps/appsModel'

export function AppDetailSheet({ app, connected, onOpen }: { app: AppCard | null; connected: boolean; onOpen: (url: string) => void }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const trust = useAppTrust(app?.domain ?? '', app?.name, app ? { domain: app.domain, url: app.url, publisher: app.publisher } : null)
  if (!app) return null

  let released = ''
  if (app.releasedAt) {
    try {
      released = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(app.releasedAt)
    } catch {
      released = new Date(app.releasedAt).toLocaleDateString()
    }
  }
  const facts = [
    app.category ? categoryLabel(app.category) : '',
    released ? t('apps_details_released', { date: released }) : '',
    connected ? '' : t('apps_opens_in_browser')
  ]
    .filter(Boolean)
    .join(' · ')
  const url = launchableUrl(app)
  const action = connected ? t('apps_menu_open') : t('apps_get')

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {app.banner ? (
        <View style={[styles.banner, { backgroundColor: colors.fillTertiary }]}>
          <ExpoImage source={{ uri: app.banner }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
        </View>
      ) : null}

      <View style={styles.header}>
        <AppIcon app={app} size={72} />
        <View style={styles.headerText}>
          <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={2} accessibilityRole="header">
            {app.name}
          </Text>
          <Text style={[styles.by, { color: colors.textSecondary }]} numberOfLines={1}>
            {trust.publisherName ? t('apps_details_by', { name: trust.publisherName }) : app.domain}
          </Text>
          <View style={styles.badges}>
            {trust.verified ? <VerifiedBadge publisherName={trust.publisherName} /> : null}
            {isNew(app) ? (
              <Text style={[styles.newPill, { color: colors.background, backgroundColor: colors.textPrimary }]}>{t('apps_new')}</Text>
            ) : null}
          </View>
        </View>
      </View>
      {facts ? <Text style={[styles.facts, { color: colors.textSecondary }]}>{facts}</Text> : null}

      {/* A name that claims another site ("PayPal.com Wallet" on another domain) */}
      {trust.nameMismatch ? (
        <View style={[styles.warning, { backgroundColor: colors.fillTertiary }]} accessibilityRole="alert">
          <Ionicons name="warning-outline" size={18} color={colors.warning} />
          <Text style={[styles.warningText, { color: colors.textPrimary }]}>
            {t('trustx_name_mismatch', { claimed: trust.nameMismatch.claimed, domain: trust.nameMismatch.domain })}
          </Text>
        </View>
      ) : null}

      <Button
        label={action}
        icon="open-outline"
        fullWidth
        disabled={!url}
        onPress={() => url && onOpen(url)}
        accessibilityHint={connected ? undefined : t('apps_get_hint')}
        style={styles.action}
      />
      {!connected ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('apps_get_hint')}</Text> : null}

      {app.description ? <Text style={[styles.description, { color: colors.textPrimary }]}>{app.description}</Text> : null}

      {app.screenshots && app.screenshots.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.shots}
          style={styles.shotsRow}
          accessibilityLabel={t('apps_details_screenshots')}
        >
          {app.screenshots.map(shot => (
            <ExpoImage
              key={shot}
              source={{ uri: shot }}
              style={[styles.shot, { backgroundColor: colors.fillTertiary }]}
              contentFit="cover"
              cachePolicy="memory-disk"
              accessibilityIgnoresInvertColors
            />
          ))}
        </ScrollView>
      ) : null}

      {app.changelog ? (
        <View style={styles.block}>
          <Text style={[styles.blockTitle, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('apps_details_whats_new')}
          </Text>
          <Text style={[styles.blockBody, { color: colors.textSecondary }]}>{app.changelog}</Text>
        </View>
      ) : null}

      {app.tags && app.tags.length > 0 ? (
        <View style={styles.tags}>
          {app.tags.slice(0, 12).map(tag => (
            <Text key={tag} style={[styles.tag, { color: colors.textSecondary, backgroundColor: colors.fillTertiary }]}>
              {tag}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={[styles.domain, { color: colors.textTertiary }]} selectable>
        {app.domain}
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  banner: { height: 150, borderRadius: radii.xl, overflow: 'hidden', marginBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerText: { flex: 1, minWidth: 0 },
  name: { ...typography.title2 },
  by: { ...typography.subhead, marginTop: 2 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  newPill: { ...typography.caption2, fontWeight: '700', paddingHorizontal: spacing.sm, paddingVertical: 1, borderRadius: radii.pill, overflow: 'hidden' },
  facts: { ...typography.footnote, marginTop: spacing.md },
  warning: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg, marginTop: spacing.lg },
  warningText: { ...typography.footnote, flex: 1 },
  action: { marginTop: spacing.lg },
  hint: { ...typography.caption1, marginTop: spacing.sm, textAlign: 'center' },
  description: { ...typography.body, marginTop: spacing.xl },
  shotsRow: { marginTop: spacing.xl, marginHorizontal: -spacing.xl },
  shots: { gap: spacing.md, paddingHorizontal: spacing.xl },
  shot: { width: 150, height: 300, borderRadius: radii.lg },
  block: { marginTop: spacing.xl },
  blockTitle: { ...typography.headline },
  blockBody: { ...typography.subhead, marginTop: spacing.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xl },
  tag: { ...typography.caption1, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.pill, overflow: 'hidden' },
  domain: { ...typography.caption1, marginTop: spacing.xl, fontVariant: ['tabular-nums'] }
})
