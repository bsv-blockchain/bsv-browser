/**
 * A collectible's picture in a square, as desktop's CollectibleImage: a pulsing placeholder while
 * it loads, and a quiet stand-in when there is no picture (text inscriptions show their first
 * lines; other kinds name their type) or it couldn't be loaded.
 *
 * Pictures load when the card is drawn: the grids are virtualised lists, so that is when a card
 * comes near the screen. expo-image keeps them in memory and on disk; b:// drawings are also kept
 * on disk by core/collectibles/collectiblesArt.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { SkeletonBlock } from '@bsv/expo-wallet-toolbox/ui/components/ui/Skeleton'
import type { AppChain } from '@bsv/expo-wallet-toolbox/core/networks'
import type { Collectible } from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import { pictureUri } from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesArt'

type PictureState = { status: 'loading' | 'none' | 'error'; uri?: undefined } | { status: 'ready'; uri: string }

function usePicture(item: Pick<Collectible, 'outpoint' | 'picture'> | undefined, chain: AppChain): PictureState {
  const key = item ? `${chain}:${item.outpoint}:${item.picture.kind === 'b' ? item.picture.txid : ''}` : ''
  // The loader keeps one promise per picture, so asking again for the same one is free.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const promise = useMemo(() => (item ? pictureUri(item, chain) : null), [key])
  const [settled, setSettled] = useState<{ key: string; state: PictureState } | null>(null)
  useEffect(() => {
    if (!promise) return
    let alive = true
    promise.then(
      uri => alive && setSettled({ key, state: { status: 'ready', uri } }),
      () => alive && setSettled({ key, state: { status: 'error' } })
    )
    return () => {
      alive = false
    }
  }, [promise, key])
  if (!promise) return { status: 'none' }
  return settled?.key === key ? settled.state : { status: 'loading' }
}

export function CollectibleImage({
  item,
  chain,
  radius = 12,
  alt,
  style
}: {
  item: Collectible | undefined
  chain: AppChain
  radius?: number
  /** the picture's text alternative; leave out when the name is read beside it */
  alt?: string
  style?: StyleProp<ViewStyle>
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const picture = usePicture(item, chain)
  const [brokenUri, setBrokenUri] = useState<string | undefined>()
  const broken = !!picture.uri && brokenUri === picture.uri
  const kind = item?.picture.kind
  const failed = picture.status === 'error' || broken

  let body: React.ReactNode
  if (picture.status === 'ready' && !broken) {
    body = (
      <Image
        source={{ uri: picture.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={item?.outpoint}
        transition={120}
        onError={() => setBrokenUri(picture.uri)}
        accessible={!!alt}
        accessibilityLabel={alt}
      />
    )
  } else if (picture.status === 'loading' && (kind === 'b' || kind === 'inline')) {
    body = <SkeletonBlock width="100%" height={0} radius={0} style={StyleSheet.absoluteFill} />
  } else if (item?.picture.kind === 'text' && !failed) {
    body = (
      <View style={styles.center} accessible={!!alt} accessibilityLabel={alt}>
        <Text
          style={[
            styles.snippet,
            { color: colors.textSecondary },
            item.picture.contentType === 'application/json' && styles.mono
          ]}
          numberOfLines={6}
        >
          {item.picture.text}
        </Text>
      </View>
    )
  } else {
    body = (
      <View style={styles.center} accessible={!!alt} accessibilityLabel={alt}>
        <Ionicons name={kind === 'text' ? 'document-text-outline' : 'image-outline'} size={26} color={colors.textTertiary} />
        <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={2}>
          {failed ? t('collect_picture_failed') : item?.picture.kind === 'none' ? item.picture.contentType : t('collect_picture_none')}
        </Text>
      </View>
    )
  }

  return (
    <View style={[styles.frame, { borderRadius: radius, backgroundColor: colors.fillTertiary }, style]}>{body}</View>
  )
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1, overflow: 'hidden' },
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.md
  },
  snippet: { ...typography.caption1, textAlign: 'center' },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  caption: { ...typography.caption1, textAlign: 'center' }
})
