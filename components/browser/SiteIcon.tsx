/**
 * A site's icon in a rounded tile, with the site's first letter underneath
 * until (or unless) the real icon loads. Icons come from faviconStore, which
 * reads them from the page itself.
 */
import React from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { observer } from 'mobx-react-lite'
import { Image as ExpoImage } from 'expo-image'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import faviconStore from '@/stores/faviconStore'
import { hostOf } from '@/utils/generalHelpers'

function SiteIconBase({
  url,
  size = 28,
  radius,
  style
}: {
  url: string
  size?: number
  radius?: number
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const icon = faviconStore.iconFor(url)
  const letter = (hostOf(url).replace(/^www\./, '')[0] ?? '?').toUpperCase()
  const inset = Math.round(size * 0.14)
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: radius ?? size * 0.25,
          backgroundColor: colors.surfaceSunken,
          borderColor: colors.surfaceSunkenBorder
        },
        style
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {icon ? null : (
        <Text style={{ fontSize: size * 0.44, fontWeight: '700', color: colors.textSecondary }}>{letter}</Text>
      )}
      {icon ? (
        <ExpoImage
          source={{ uri: icon }}
          style={[StyleSheet.absoluteFill, { margin: inset, borderRadius: (radius ?? size * 0.25) / 2 }]}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={120}
          onError={() => faviconStore.markBroken(url)}
        />
      ) : null}
    </View>
  )
}

export const SiteIcon = observer(SiteIconBase)

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth }
})
