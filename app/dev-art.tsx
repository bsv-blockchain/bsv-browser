/**
 * Development builds only: every empty-state illustration on one page, so
 * the art can be checked in light and dark mode (and with Reduce Motion) without
 * emptying the real lists. Open with bsv-browser://dev-art. Same idea as BSV
 * Wallet's app/dev-art.tsx. In a release build it redirects home.
 */
import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Redirect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { HistoryArt } from '@/components/art/HistoryArt'
import { BrowseArt } from '@/components/art/BrowseArt'
import { BookmarksArt } from '@/components/art/BookmarksArt'
import { SitePermissionsArt } from '@/components/art/SitePermissionsArt'
import { ActivityArt } from '@/components/art/ActivityArt'
import { ConnectionsArt } from '@/components/art/ConnectionsArt'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { StartArt } from '@/components/art/StartArt'
import { QuicklinkArt } from '@/components/art/QuicklinkArt'
import { CertifiersArt } from '@/components/art/CertifiersArt'
import { RequestsArt } from '@/components/art/RequestsArt'

const PIECES: [string, React.ComponentType][] = [
  ['Bookmarks & history sheet', BrowseArt],
  ['History', HistoryArt],
  ['Bookmarks', BookmarksArt],
  ['Site permissions', SitePermissionsArt],
  ['Wallet activity', ActivityArt],
  ['Connections', ConnectionsArt],
  ['No search results', NoMatchArt],
  ['Start page (first use)', StartArt],
  ['Search keywords', QuicklinkArt],
  ['Trusted certifiers', CertifiersArt],
  ['Payment requests', RequestsArt],
  ['Payment requests (no message box)', () => <RequestsArt disconnected />]
]

export default function DevArt() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  if (!__DEV__) return <Redirect href="/" />
  return (
    <ScrollView
      style={{ backgroundColor: colors.backgroundSecondary }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xxxl }}
    >
      {PIECES.map(([label, Art]) => (
        <View key={label} style={styles.piece}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
          <Art />
        </View>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  piece: { alignItems: 'center', marginBottom: spacing.xxl },
  label: { ...typography.footnote, fontWeight: '600', marginBottom: spacing.sm }
})
