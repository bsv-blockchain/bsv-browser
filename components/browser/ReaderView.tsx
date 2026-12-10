/**
 * Reader view: the page's article as plain, comfortable text. A serif face, a
 * measure that keeps lines readable, reading time, and the person's own text
 * size and theme (light, sepia, dark, or following the app). Pages that aren't
 * articles say so instead of showing a mangled page.
 */
import React, { useState } from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image as ExpoImage } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { darkColors, lightColors, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { WebView } from 'react-native-webview'
import { ReaderArt } from '@/components/art/StatusArt'
import { SkeletonBlock } from '@bsv/expo-wallet-toolbox/ui/components/ui/Skeleton'
import readerStore, { READER_EXTRACT_JS, type ReaderBlock, type ReaderTheme } from '@/stores/readerStore'

const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' })
const SHEET = Platform.OS === 'ios'

const PALETTES: Record<ReaderTheme, { bg: string; ink: string; sub: string; rule: string; chip: string }> = {
  light: {
    bg: lightColors.background,
    ink: lightColors.textPrimary,
    sub: lightColors.textSecondary,
    rule: lightColors.separator,
    chip: lightColors.backgroundSecondary
  },
  // Sepia is the one reading palette the app theme has no counterpart for.
  sepia: { bg: '#F6EEDC', ink: '#3B2F22', sub: '#7A6A55', rule: 'rgba(59,47,34,0.12)', chip: '#EDE2CB' },
  dark: {
    bg: darkColors.background,
    ink: darkColors.textPrimary,
    sub: darkColors.textSecondary,
    rule: darkColors.separator,
    chip: darkColors.backgroundElevated
  }
}

function Block({ b, size, p }: { b: ReaderBlock; size: number; p: (typeof PALETTES)[ReaderTheme] }) {
  const body = { fontFamily: SERIF, fontSize: size, lineHeight: Math.round(size * 1.6), color: p.ink }
  switch (b.t) {
    case 'img':
      return (
        <ExpoImage
          source={{ uri: b.src }}
          style={styles.image}
          contentFit="contain"
          accessibilityLabel={b.alt || undefined}
          accessible={!!b.alt}
        />
      )
    case 'h':
      return (
        <Text
          style={[styles.heading, { color: p.ink, fontSize: size * 1.2, lineHeight: size * 1.5 }]}
          accessibilityRole="header"
        >
          {b.x}
        </Text>
      )
    case 'li':
      return (
        <View style={styles.li}>
          <Text style={body}>•</Text>
          <Text style={[body, { flex: 1 }]}>{b.x}</Text>
        </View>
      )
    case 'q':
      return (
        <View style={[styles.quote, { borderLeftColor: p.rule }]}>
          <Text style={[body, { fontStyle: 'italic' }]}>{b.x}</Text>
        </View>
      )
    case 'pre':
      return <Text style={[styles.pre, { color: p.ink, backgroundColor: p.chip, fontSize: size * 0.8 }]}>{b.x}</Text>
    case 'cap':
      return <Text style={[styles.caption, { color: p.sub }]}>{b.x}</Text>
    default:
      return <Text style={[body, styles.paragraph]}>{b.x}</Text>
  }
}

function ReaderViewBase() {
  const { t } = useTranslation()
  const { isDark } = useTheme()
  const insets = useSafeAreaInsets()
  const [controls, setControls] = useState(false)
  const theme: ReaderTheme = readerStore.theme === 'auto' ? (isDark ? 'dark' : 'light') : readerStore.theme
  const p = PALETTES[theme]
  const c = readerStore.content
  const minutes = c ? Math.max(1, Math.round(c.words / 230)) : 0

  return (
    <Modal
      visible={readerStore.visible}
      animationType="slide"
      // iOS: a page sheet, so a swipe down puts the page back (Safari's reader
      // feel); Android: full screen, closed by Back or Done
      presentationStyle={SHEET ? 'pageSheet' : 'fullScreen'}
      onRequestClose={() => readerStore.close()}
    >
      <View style={[styles.root, { backgroundColor: p.bg, paddingTop: SHEET ? 0 : insets.top }]}>
        {SHEET ? <View style={[styles.grabber, { backgroundColor: p.sub }]} /> : null}
        {/* hidden: loads the page and posts its article back (scripts allowed here) */}
        {readerStore.source ? (
          <View
            style={styles.extractor}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <WebView
              source={{ uri: readerStore.source.url }}
              incognito={readerStore.source.isPrivate}
              injectedJavaScript={READER_EXTRACT_JS}
              onMessage={e => {
                try {
                  const msg = JSON.parse(e.nativeEvent.data)
                  if (msg?.type === 'READER_CONTENT') readerStore.receive(msg)
                } catch {}
              }}
              javaScriptEnabled
              mediaPlaybackRequiresUserAction
              allowsInlineMediaPlayback={false}
            />
          </View>
        ) : null}
        <View style={[styles.header, { borderBottomColor: p.rule }]}>
          <TouchableOpacity onPress={() => readerStore.close()} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.headerButton, { color: p.ink }]}>{t('done')}</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: p.sub }]} numberOfLines={1}>
            {c?.site ?? ''}
          </Text>
          <TouchableOpacity
            onPress={() => setControls(v => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('reader_appearance')}
            accessibilityState={{ expanded: controls }}
          >
            <Ionicons name="text-outline" size={22} color={p.ink} />
          </TouchableOpacity>
        </View>

        {controls ? (
          <View style={[styles.controls, { borderBottomColor: p.rule }]}>
            <View style={styles.sizeRow}>
              <TouchableOpacity
                onPress={() => readerStore.stepSize(-1)}
                style={[styles.sizeButton, { backgroundColor: p.chip }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_smaller')}
              >
                <Text style={{ fontFamily: SERIF, fontSize: 15, color: p.ink }}>A</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => readerStore.stepSize(1)}
                style={[styles.sizeButton, { backgroundColor: p.chip }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_larger')}
              >
                <Text style={{ fontFamily: SERIF, fontSize: 22, color: p.ink }}>A</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.themeRow} accessibilityRole="radiogroup">
              {(['light', 'sepia', 'dark'] as ReaderTheme[]).map(k => {
                const on = theme === k
                return (
                  <TouchableOpacity
                    key={k}
                    onPress={() => readerStore.setTheme(k)}
                    style={[
                      styles.themeDot,
                      {
                        backgroundColor: PALETTES[k].bg,
                        borderColor: on ? p.ink : PALETTES[k].rule,
                        borderWidth: on ? 2 : 1
                      }
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={t(`reader_theme_${k}`)}
                  >
                    <Text style={{ fontFamily: SERIF, fontSize: 15, color: PALETTES[k].ink }}>Aa</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          </View>
        ) : null}

        {readerStore.loading ? (
          // the article's shape while it's being read from the page
          <View style={styles.article} accessible accessibilityRole="progressbar" accessibilityLabel={t('reader_view')}>
            <SkeletonBlock width={90} height={10} style={{ marginBottom: spacing.md }} />
            <SkeletonBlock width="85%" height={28} radius={8} />
            <SkeletonBlock width="60%" height={28} radius={8} style={{ marginBottom: spacing.xl, marginTop: 8 }} />
            {[100, 96, 98, 72, 0, 100, 94, 88].map((w, i) =>
              w ? (
                <SkeletonBlock key={i} width={`${w}%`} height={14} style={{ marginBottom: 12 }} />
              ) : (
                <View key={i} style={{ height: 16 }} />
              )
            )}
          </View>
        ) : !c ? (
          <View style={styles.center}>
            <ReaderArt />
            <BalancedText style={[styles.unavailableTitle, { color: p.ink }]} accessibilityRole="header">
              {t('reader_unavailable_title')}
            </BalancedText>
            <BalancedText style={[styles.unavailableBody, { color: p.sub }]}>
              {t('reader_unavailable_body')}
            </BalancedText>
          </View>
        ) : (
          <ScrollView contentContainerStyle={[styles.article, { paddingBottom: insets.bottom + spacing.xxxl }]}>
            <Text style={[styles.meta, { color: p.sub }]}>
              {[c.byline, t('reader_min_read', { count: minutes })].filter(Boolean).join(' · ')}
            </Text>
            <Text
              style={[
                styles.title,
                { color: p.ink, fontSize: readerStore.size * 1.55, lineHeight: readerStore.size * 1.9 }
              ]}
              accessibilityRole="header"
            >
              {c.title}
            </Text>
            {c.blocks
              // the page's own h1 repeats the title
              .filter((b, i) => !(i < 3 && b.t === 'h' && 'x' in b && b.x === c.title))
              .map((b, i) => (
                <Block key={i} b={b} size={readerStore.size} p={p} />
              ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}

export const ReaderView = observer(ReaderViewBase)

const styles = StyleSheet.create({
  root: { flex: 1 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 6, opacity: 0.35 },
  extractor: { position: 'absolute', width: 390, height: 844, left: -10000, top: 0, opacity: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  headerButton: { ...typography.body, fontWeight: '600' },
  headerTitle: { ...typography.footnote, flex: 1, textAlign: 'center' },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  sizeRow: { flexDirection: 'row', gap: spacing.sm },
  sizeButton: { width: 52, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  themeRow: { flexDirection: 'row', gap: spacing.sm },
  themeDot: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl, gap: spacing.sm },
  unavailableTitle: { ...typography.headline, textAlign: 'center', marginTop: spacing.sm },
  unavailableBody: { ...typography.subhead, textAlign: 'center' },
  article: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, maxWidth: 720, alignSelf: 'center', width: '100%' },
  meta: { ...typography.footnote, marginBottom: spacing.sm },
  title: { fontFamily: SERIF, fontWeight: '700', marginBottom: spacing.xl },
  heading: { fontFamily: SERIF, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm },
  paragraph: { marginBottom: spacing.lg },
  li: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm, paddingLeft: spacing.xs },
  quote: { borderLeftWidth: 3, paddingLeft: spacing.md, marginBottom: spacing.lg },
  pre: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    padding: spacing.md,
    borderRadius: 8,
    marginBottom: spacing.lg
  },
  caption: { ...typography.footnote, textAlign: 'center', marginBottom: spacing.lg },
  image: { width: '100%', height: 220, marginBottom: spacing.lg, borderRadius: 8 }
})
