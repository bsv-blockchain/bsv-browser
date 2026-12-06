/**
 * A bottom sheet with two resting heights, after Apple Maps and Chrome's menu:
 *
 *   half  ~56% of the screen: the content does not scroll, so any swipe moves
 *         the sheet (up to expand, down to close)
 *   full  the whole screen below the status bar: the content scrolls, a header
 *         with a title and Done fades in, and pulling down from the top of the
 *         list (or dragging the header) brings it back to half
 *
 * Release decides by position plus a short projection of the fling velocity,
 * snapping to the nearest of full, half and closed. Kept separate from the
 * toolbox Sheet so the browser's other sheets keep their single height.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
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

const HALF = 0.56
const SPRING = { mass: 1, stiffness: 320, damping: 36 }
/** how far below the top of the list a pull must reach to collapse to half */
const PULL_TO_COLLAPSE = 60

export function DetentSheet({
  visible,
  onClose,
  title,
  expandRequest = false,
  children
}: {
  visible: boolean
  onClose: () => void
  /** shown in the header once the sheet is full screen */
  title: string
  /** when this turns true the sheet goes full screen (e.g. an edit view that needs the room) */
  expandRequest?: boolean
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { height: windowHeight } = useWindowDimensions()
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
  // the full-screen header fades in over the last third of the travel to full
  // the top bar only needs room for the title once it shows: a handle's height at half
  const topStyle = useAnimatedStyle(() => ({
    height: interpolate(y.get(), [halfY * 0.35, 0], [22, 52], Extrapolation.CLAMP)
  }))
  const headerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [halfY * 0.35, 0], [0, 1], Extrapolation.CLAMP)
  }))
  const handleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [halfY * 0.35, 0], [1, 0], Extrapolation.CLAMP)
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
              backgroundColor: colors.sheetBase,
              borderTopColor: colors.surfaceRaisedBorder
            },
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
          {/* handle at half; title and Done at full. Always draggable. */}
          <GestureDetector gesture={headerPan}>
            <Animated.View style={[styles.top, topStyle]}>
              <Animated.View style={[styles.handleWrap, handleStyle]} pointerEvents="none">
                <View style={[styles.handle, { backgroundColor: colors.fillSecondary }]} />
              </Animated.View>
              <Animated.View
                style={[styles.header, headerStyle]}
                pointerEvents={expanded ? 'auto' : 'none'}
                accessibilityElementsHidden={!expanded}
                importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
              >
                <View style={styles.headerSide} />
                <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
                  {title}
                </Text>
                <TouchableOpacity
                  style={[styles.headerSide, styles.done]}
                  onPress={onClose}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={[styles.doneText, { color: colors.info }]}>{t('done')}</Text>
                </TouchableOpacity>
              </Animated.View>
            </Animated.View>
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0 -12px 30px rgba(0,0,0,0.35)'
  },
  top: { justifyContent: 'center', overflow: 'hidden' },
  handleWrap: { position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
  headerSide: { width: 64 },
  title: { ...typography.headline, flex: 1, textAlign: 'center' },
  done: { alignItems: 'flex-end' },
  doneText: { ...typography.body, fontWeight: '600' }
})
