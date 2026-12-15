/**
 * Swipe a list row left to delete it (Mail / Chrome history pattern). The red
 * action grows in from the edge; letting go past the threshold deletes, and the
 * caller shows an Undo toast. Screen readers keep the row's own Delete action.
 */
import React, { useRef } from 'react'
import { Animated, StyleSheet, Text } from 'react-native'
import { Swipeable } from 'react-native-gesture-handler'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'

export function SwipeToDelete({
  onDelete,
  enabled = true,
  children
}: {
  onDelete: () => void
  enabled?: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const ref = useRef<Swipeable>(null)

  if (!enabled) return <>{children}</>

  return (
    <Swipeable
      ref={ref}
      friction={1.4}
      rightThreshold={72}
      overshootRight
      renderRightActions={(_progress, dragX) => {
        const scale = dragX.interpolate({ inputRange: [-96, -24], outputRange: [1, 0.6], extrapolate: 'clamp' })
        return (
          <Animated.View style={[styles.action, { backgroundColor: colors.error }]}>
            <Animated.View style={[styles.inner, { transform: [{ scale }] }]}>
              <Ionicons name="trash-outline" size={20} color="#fff" />
              <Text style={styles.label}>{t('delete')}</Text>
            </Animated.View>
          </Animated.View>
        )
      }}
      onSwipeableWillOpen={() => {
        haptics.tap()
        onDelete()
        // the row is gone on the next render; reset in case it isn't (e.g. undo)
        ref.current?.close()
      }}
    >
      {children}
    </Swipeable>
  )
}

const styles = StyleSheet.create({
  action: { flex: 1, justifyContent: 'center', alignItems: 'flex-end', paddingRight: spacing.lg },
  inner: { alignItems: 'center', gap: 2, minWidth: 64 },
  label: { ...typography.caption1, color: '#fff', fontWeight: '600' }
})
