/**
 * A formatted message (core/format.ts `parse`) drawn with React Native text: bold, italic,
 * strikethrough, code, quotes, lists, links (they open in the Browser) and mentions (stronger when
 * it's you). `tone` carries the colours so the same text reads on a dark bubble and on the page.
 */
import React from 'react'
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native'
import { useTranslation } from 'react-i18next'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { parse, type Block, type Inline } from './core/format'

export interface RichTone {
  fg: string
  muted: string
  link: string
  mentionFg: string
  mentionBg: string
  youFg: string
  youBg: string
  codeBg: string
  bar: string
}

type Palette = {
  textPrimary: string
  textSecondary: string
  background: string
  info: string
  fillSecondary: string
  fillTertiary: string
  textOnAccent: string
  warning: string
}

/** Colours for text on the page, or (inverted) on a dark bubble. */
export function richTone(colors: Palette, inverted: boolean): RichTone {
  return inverted
    ? { fg: colors.background, muted: colors.background, link: colors.background, mentionFg: colors.background, mentionBg: 'rgba(128,128,128,0.35)', youFg: colors.textPrimary, youBg: colors.background, codeBg: 'rgba(128,128,128,0.3)', bar: colors.background }
    : { fg: colors.textPrimary, muted: colors.textSecondary, link: colors.info, mentionFg: colors.info, mentionBg: colors.fillSecondary, youFg: colors.textOnAccent, youBg: colors.info, codeBg: colors.fillSecondary, bar: colors.textSecondary }
}

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' })

interface Ctx {
  tone: RichTone
  nameOf: (who: string) => string
  me?: string
  onLink: (href: string) => void
  openLink: string
  /** the row's long press: nested pressable text would otherwise take it */
  onLongPress?: () => void
}

function inlines(pieces: Inline[], ctx: Ctx): React.ReactNode[] {
  return pieces.map((p, i) => {
    switch (p.t) {
      case 'text':
        return p.v
      case 'bold':
        return <Text key={i} style={styles.bold}>{inlines(p.c, ctx)}</Text>
      case 'italic':
        return <Text key={i} style={styles.italic}>{inlines(p.c, ctx)}</Text>
      case 'strike':
        return <Text key={i} style={styles.strike}>{inlines(p.c, ctx)}</Text>
      case 'code':
        return <Text key={i} style={{ fontFamily: MONO, backgroundColor: ctx.tone.codeBg, fontSize: 15 }}>{` ${p.v} `}</Text>
      case 'link':
        return (
          <Text key={i} style={{ color: ctx.tone.link, textDecorationLine: 'underline' }} accessibilityRole="link" accessibilityHint={ctx.openLink} onPress={() => ctx.onLink(p.href)} onLongPress={ctx.onLongPress}>
            {inlines(p.c, ctx)}
          </Text>
        )
      case 'mention': {
        const you = !!ctx.me && p.who === ctx.me.toLowerCase()
        return (
          <Text key={i} style={{ color: you ? ctx.tone.youFg : ctx.tone.mentionFg, backgroundColor: you ? ctx.tone.youBg : ctx.tone.mentionBg, fontWeight: '600' }}>
            {` @${ctx.nameOf(p.who)} `}
          </Text>
        )
      }
    }
  })
}

function blocks(list: Block[], ctx: Ctx, base: TextStyle): React.ReactNode[] {
  return list.map((b, i) => {
    const gap = i === 0 ? 0 : spacing.xs
    switch (b.t) {
      case 'p':
        return <Text key={i} style={[base, { marginTop: gap }]} onLongPress={ctx.onLongPress} maxFontSizeMultiplier={1.8}>{inlines(b.c, ctx)}</Text>
      case 'quote':
        return (
          <View key={i} style={[styles.quote, { borderStartColor: ctx.tone.bar, marginTop: gap }]}>
            {blocks(b.c, ctx, { ...base, color: ctx.tone.muted })}
          </View>
        )
      case 'code':
        return (
          <View key={i} style={[styles.codeBlock, { backgroundColor: ctx.tone.codeBg, marginTop: gap }]}>
            <Text style={{ fontFamily: MONO, fontSize: 14, lineHeight: 19, color: ctx.tone.fg }} onLongPress={ctx.onLongPress} maxFontSizeMultiplier={1.6}>{b.v}</Text>
          </View>
        )
      case 'list':
        return (
          <View key={i} style={{ marginTop: gap, gap: 2 }}>
            {b.items.map((item, n) => (
              <View key={n} style={styles.item}>
                <Text style={[base, styles.marker]} maxFontSizeMultiplier={1.8}>{b.ordered ? `${b.start + n}.` : '•'}</Text>
                <Text style={[base, styles.itemText]} onLongPress={ctx.onLongPress} maxFontSizeMultiplier={1.8}>{inlines(item, ctx)}</Text>
              </View>
            ))}
          </View>
        )
    }
  })
}

export const RichText = React.memo(function RichText({ source, tone, nameOf, me, onLink, onLongPress, style }: { source: string; tone: RichTone; nameOf: (who: string) => string; me?: string; onLink: (href: string) => void; onLongPress?: () => void; style?: TextStyle }) {
  const { t } = useTranslation()
  const parsed = React.useMemo(() => parse(source), [source])
  const ctx: Ctx = { tone, nameOf, me, onLink, openLink: t('msg_open_link'), onLongPress }
  return <View>{blocks(parsed, ctx, { ...typography.body, color: tone.fg, ...style })}</View>
})

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  quote: { borderStartWidth: 3, paddingStart: spacing.sm },
  codeBlock: { borderRadius: 8, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  item: { flexDirection: 'row', gap: spacing.xs },
  marker: { minWidth: 20, textAlign: 'right' },
  itemText: { flex: 1 }
})
