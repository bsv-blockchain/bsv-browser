/**
 * A bottom sheet with two resting heights, after Apple Maps and Chrome's menu:
 *
 *   half  ~60% of the screen: the content does not scroll, so any swipe moves
 *         the sheet (up to expand, down to close)
 *   full  the whole screen below the status bar: the content scrolls, and
 *         pulling down from the top of the list (or dragging the header) brings
 *         it back to half
 *
 * Release decides by position plus a short projection of the fling velocity,
 * snapping to the nearest of full, half and closed. Kept separate from the
 * toolbox Sheet so the browser's other sheets keep their single height, but
 * dressed the same as it (desktop's BottomSheet): top radius 24, the same deep
 * soft shadow, the sheetTop → sheetBase gradient, a 36×4 handle, a centred
 * headline title with an optional centred description, and the round close
 * button on the right at both heights.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { SHEET_RADIUS, SHEET_SHADOW, SheetCloseButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'

// 0.56 plus room for the title row the sheet now shows at both heights
const HALF = 0.6
const SPRING = { mass: 1, stiffness: 320, damping: 36 }
/** how far below the top of the list a pull must reach to collapse to half */
const PULL_TO_COLLAPSE = 60

export function DetentSheet({
  visible,
  onClose,
  title,
  description,
  expandRequest = false,
  children
}: {
  visible: boolean
  onClose: () => void
  /** the centred headline in the sheet's header */
  title: string
  /** one centred line under the title */
  description?: string
  /** when this turns true the sheet goes full screen (e.g. an edit view that needs the room) */
  expandRequest?: boolean
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { height: windowHeight, width: windowWidth } = useWindowDimensions()
  // iPad and landscape: phone-like width in the middle, as the toolbox Sheet does
  const sideInset = windowWidth > 640 + 48 ? (windowWidth - 640) / 2 : 0
  const reduced = useReducedMotion()

  const fullHeight = windowHeight - insets.top - 8
  const halfY = fullHeight - windowHeight * HALF // translateY at half height
  const closedY = fullHeight

  const y = useSharedValue(closedY)
  const startY = useSharedValue(0)
  const [rendered, setRendered] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const scrollRef = useRef<ScrollView>(null)

  const animateTo = useCallback(
    (target: number, velocity = 0, done?: () => void) => {
      'worklet'
      const finish = (finished?: boolean) => {
        'worklet'
        if (finished && done) runOnJS(done)()
      }
      y.set(
        reduced ? withTiming(target, { duration: 180 }, finish) : withSpring(target, { ...SPRING, velocity }, finish)
      )
    },
    [reduced, y]
  )

  // opening mounts the sheet at half; derived during render, not in an effect
  const [prevVisible, setPrevVisible] = useState(visible)
  if (visible !== prevVisible) {
    setPrevVisible(visible)
    if (visible) {
      setRendered(true)
      setExpanded(false)
    }
  }

  // ...and the motion: up to half on open, all the way down on close
  useEffect(() => {
    if (visible) {
      y.set(closedY)
      animateTo(halfY)
    } else {
      animateTo(closedY, 0, () => setRendered(false))
    }
  }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps

  // a request for full screen: state during render, motion in the effect
  const [prevExpandRequest, setPrevExpandRequest] = useState(expandRequest)
  if (expandRequest !== prevExpandRequest) {
    setPrevExpandRequest(expandRequest)
    if (expandRequest && visible) setExpanded(true)
  }
  useEffect(() => {
    if (expandRequest && visible) animateTo(0)
  }, [expandRequest]) // eslint-disable-line react-hooks/exhaustive-deps

  // back at half, the list starts from the top again
  useEffect(() => {
    if (!expanded) scrollRef.current?.scrollTo({ y: 0, animated: false })
  }, [expanded])

  const settle = (expand: boolean) => setExpanded(expand)

  // one gesture per detector (a gesture object can't be attached twice)
  const makePan = () =>
    Gesture.Pan()
      .activeOffsetY([-8, 8])
      .failOffsetX([-20, 20])
      .onStart(() => {
        startY.set(y.get())
      })
      .onUpdate(e => {
        // a little resistance above full
        const next = startY.get() + e.translationY
        y.set(next < 0 ? next / 4 : next)
      })
      .onEnd(e => {
        const projected = y.get() + e.velocityY * 0.18
        const targets = [0, halfY, closedY]
        let target = targets[0]
        for (const candidate of targets)
          if (Math.abs(projected - candidate) < Math.abs(projected - target)) target = candidate
        if (target === closedY) {
          animateTo(closedY, e.velocityY, onClose)
          return
        }
        animateTo(target, e.velocityY)
        runOnJS(settle)(target === 0)
      })

  // at half the whole sheet drags; at full only the header does, and the list scrolls
  const bodyPan = makePan().enabled(!expanded)
  const headerPan = makePan()

  const onScrollEndDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (expanded && e.nativeEvent.contentOffset.y < -PULL_TO_COLLAPSE) {
      animateTo(halfY)
      settle(false)
    }
  }

  const expand = () => {
    animateTo(0)
    settle(true)
  }
  const collapse = () => {
    animateTo(halfY)
    settle(false)
  }

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(-20, y.get()) }] }))
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [halfY, closedY], [1, 0], Extrapolation.CLAMP)
  }))

  if (!rendered) return null

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('dismiss')}
        />
      </Animated.View>

      <GestureDetector gesture={bodyPan}>
        <Animated.View
          style={[
            styles.sheet,
            {
              height: fullHeight + 40, // extra below the screen edge, so a fling past full shows no gap
              top: insets.top + 8,
              left: sideInset,
              right: sideInset,
              backgroundColor: colors.sheetBase,
              borderTopColor: colors.surfaceRaisedBorder
            },
            styles.shadow,
            sheetStyle
          ]}
          // VoiceOver: the two heights as actions on the sheet itself
          accessibilityActions={[
            { name: 'expand', label: t('a11y_expand_menu') },
            { name: 'collapse', label: t('a11y_collapse_menu') },
            { name: 'escape', label: t('dismiss') }
          ]}
          onAccessibilityAction={e => {
            if (e.nativeEvent.actionName === 'expand') expand()
            else if (e.nativeEvent.actionName === 'collapse') collapse()
            else onClose()
          }}
          onAccessibilityEscape={onClose}
        >
          {/* the drawer is lit from its own top edge, as the toolbox Sheet */}
          <ScreenGradient from={colors.sheetTop} to={colors.sheetBase} height={480} />

          {/* handle, centred title and close, at both heights; always draggable */}
          <GestureDetector gesture={headerPan}>
            <View style={styles.top}>
              <View style={[styles.handle, { backgroundColor: colors.fillSecondary }]} />
              <View style={styles.header}>
                <View style={styles.headerSide} />
                <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1} accessibilityRole="header">
                  {title}
                </Text>
                <SheetCloseButton onPress={onClose} />
              </View>
              {description ? (
                <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
              ) : null}
            </View>
          </GestureDetector>

          <ScrollView
            ref={scrollRef}
            scrollEnabled={expanded}
            onScrollEndDrag={onScrollEndDrag}
            contentContainerStyle={{ paddingBottom: insets.bottom + 40 + spacing.xl }}
            showsVerticalScrollIndicator={expanded}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden'
  },
  // the toolbox Sheet's shadow (desktop BottomSheet: 0 -12 40 .28)
  shadow: {
    boxShadow: `0 ${SHEET_SHADOW.offset.height}px ${SHEET_SHADOW.radius}px rgba(0,0,0,${SHEET_SHADOW.opacity})`
  },
  top: { alignItems: 'center', paddingTop: spacing.sm },
  handle: { width: 36, height: 4, borderRadius: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    minHeight: 44
  },
  headerSide: { width: 44 },
  title: { ...typography.headline, flex: 1, textAlign: 'center' },
  description: {
    ...typography.subhead,
    textAlign: 'center',
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.md,
    marginTop: -spacing.xs
  }
})
