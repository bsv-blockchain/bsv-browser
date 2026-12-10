/**
 * One cell of the tabs grid or list that can be picked up and moved, built on gesture-handler's
 * Pan (activated by a long press) and Reanimated. No list library: the grid's cells sit at fixed
 * pitches, so where a card is dropped is plain arithmetic (utils/tabs/tabModel cellAt).
 *
 *   - Long press lifts the card. Let go without moving: the card's menu opens (onRelease with
 *     moved = false), so long press still means "options".
 *   - Move it: the other cards slide aside to show where it will land; let go to drop it there.
 *   - Hold it over the middle of another card for a moment (when `allowMerge`): that card is
 *     ringed ("Drop to group"); let go to put the two in one group.
 *   - A short swipe sideways still closes the tab (the swipe waits for the long press to fail).
 *
 * Shared drag state lives in the screen (useDragState): which cell is lifted (`from`), where it
 * would land (`to`) and which card it would group with (`merge`); -1 when none. Every cell reads
 * it on the UI thread to slide aside.
 */
import React, { useMemo } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable'
import Reanimated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { cellAt, shiftedIndex } from '@/utils/tabs/tabModel'

export interface DragState {
  from: SharedValue<number>
  to: SharedValue<number>
  merge: SharedValue<number>
}

export function useDragState(): DragState {
  const from = useSharedValue(-1)
  const to = useSharedValue(-1)
  const merge = useSharedValue(-1)
  return useMemo(() => ({ from, to, merge }), [from, to, merge])
}

/** The cell under a slot once the lifted cell (from) shows at `to`: the inverse of shiftedIndex. */
function unshiftedIndex(slot: number, from: number, to: number): number {
  'worklet'
  if (from < to && slot >= from && slot < to) return slot + 1
  if (to < from && slot > to && slot <= from) return slot - 1
  return slot
}

export interface GridMetrics {
  cols: number
  pitchX: number
  pitchY: number
}

interface Props {
  index: number
  count: number
  grid: GridMetrics
  drag: DragState
  /** long press does anything at all */
  enabled: boolean
  /** the card can be moved (off while searching or selecting: long press only opens the menu) */
  reorderable: boolean
  /** holding over another card offers to group them */
  allowMerge: boolean
  onLift: (index: number) => void
  /** the card the lifted one is held over (-1: none); the screen times the hold */
  onHover: (index: number) => void
  /** let go: `to` where it lands, `merge` the card it groups with (-1: none), `moved` false for a still long press */
  onRelease: (from: number, to: number, merge: number, moved: boolean) => void
  /** swipe sideways to close */
  onSwipeClose?: () => void
  /** where the card's frame is inside the cell, for the "Drop to group" ring */
  ringStyle?: StyleProp<ViewStyle>
  style?: StyleProp<ViewStyle>
  lifted?: boolean
  children: React.ReactNode
}

export function DraggableCell({
  index,
  count,
  grid,
  drag,
  enabled,
  reorderable,
  allowMerge,
  onLift,
  onHover,
  onRelease,
  onSwipeClose,
  ringStyle,
  style,
  lifted,
  children
}: Props) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const hover = useSharedValue(-1)
  const { cols, pitchX, pitchY } = grid

  // Rebuilt each render, as DetentSheet's is: gesture-handler keeps the same native handler (and
  // its tag, which the swipe's relation points at) when only callbacks and settings change.
  const pan = Gesture.Pan()
    .enabled(enabled)
    .activateAfterLongPress(350)
    .onStart(() => {
      tx.set(0)
      ty.set(0)
      hover.set(-1)
      drag.from.set(index)
      drag.to.set(index)
      drag.merge.set(-1)
      runOnJS(onLift)(index)
    })
    .onUpdate(e => {
      if (!reorderable) return
      tx.set(e.translationX)
      ty.set(e.translationY)
      const c = cellAt(index, e.translationX, e.translationY, { cols, pitchX, pitchY, count })
      if (c.index === drag.to.get()) {
        if (hover.get() !== -1) {
          hover.set(-1)
          drag.merge.set(-1)
          runOnJS(onHover)(-1)
        }
        return
      }
      if (allowMerge && c.inner) {
        const target = unshiftedIndex(c.index, index, drag.to.get())
        if (target !== index && hover.get() !== target) {
          hover.set(target)
          drag.merge.set(-1)
          runOnJS(onHover)(target)
        }
        return
      }
      if (hover.get() !== -1) {
        hover.set(-1)
        drag.merge.set(-1)
        runOnJS(onHover)(-1)
      }
      drag.to.set(c.index)
    })
    .onEnd((_e, success) => {
      if (!success) {
        // interrupted (a call, the app going away): put everything back
        runOnJS(onRelease)(index, index, -1, true)
        return
      }
      const moved = reorderable && Math.hypot(tx.get(), ty.get()) > 10
      const to = drag.to.get()
      const merge = drag.merge.get()
      if (moved && merge < 0) {
        // settle into the slot (or back into its own), then let the screen reorder
        const dx = ((to % cols) - (index % cols)) * pitchX
        const dy = (Math.floor(to / cols) - Math.floor(index / cols)) * pitchY
        tx.set(withTiming(dx, { duration: reduced ? 0 : 140 }))
        ty.set(
          withTiming(dy, { duration: reduced ? 0 : 140 }, () => {
            runOnJS(onRelease)(index, to, merge, moved)
          })
        )
        return
      }
      runOnJS(onRelease)(index, moved ? to : index, moved ? merge : -1, moved)
    })

  const animated = useAnimatedStyle(() => {
    const from = drag.from.get()
    if (from < 0) return { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }], opacity: 1 }
    const merging = drag.merge.get() >= 0
    if (from === index) {
      return {
        transform: [
          { translateX: tx.get() },
          { translateY: ty.get() },
          { scale: reduced ? 1 : withTiming(merging ? 0.9 : 1.04, { duration: 140 }) }
        ],
        opacity: merging ? 0.85 : 1
      }
    }
    const target = shiftedIndex(index, from, merging ? from : drag.to.get())
    const dx = ((target % cols) - (index % cols)) * pitchX
    const dy = (Math.floor(target / cols) - Math.floor(index / cols)) * pitchY
    const anim = (v: number) => (reduced ? v : withTiming(v, { duration: 160 }))
    return {
      transform: [
        { translateX: anim(dx) },
        { translateY: anim(dy) },
        { scale: anim(drag.merge.get() === index ? 1.04 : 1) }
      ],
      opacity: 1
    }
  })

  const ring = useAnimatedStyle(() => ({ opacity: drag.from.get() >= 0 && drag.merge.get() === index ? 1 : 0 }))

  const content = onSwipeClose ? (
    <ReanimatedSwipeable
      requireExternalGestureToFail={pan}
      friction={1}
      leftThreshold={10}
      rightThreshold={10}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={() => <SwipeAction />}
      renderRightActions={() => <SwipeAction />}
      onSwipeableWillOpen={() => onSwipeClose()}
    >
      {children}
    </ReanimatedSwipeable>
  ) : (
    children
  )

  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View style={[style, animated, lifted && styles.lifted]}>
        {content}
        <Reanimated.View
          pointerEvents="none"
          style={[styles.ring, { borderColor: colors.textPrimary }, ringStyle, ring]}
        >
          <View style={[styles.ringLabel, { backgroundColor: colors.textPrimary }]}>
            <Ionicons name="albums-outline" size={14} color={colors.background} />
            <Text style={[styles.ringText, { color: colors.background }]} numberOfLines={1}>
              {t('tabsv2_drop_to_group')}
            </Text>
          </View>
        </Reanimated.View>
      </Reanimated.View>
    </GestureDetector>
  )
}

function SwipeAction() {
  const { colors } = useTheme()
  return (
    <View style={[styles.swipe, { backgroundColor: colors.error }]}>
      <Ionicons name="trash-outline" size={22} color="#fff" />
    </View>
  )
}

const styles = StyleSheet.create({
  lifted: { zIndex: 10, elevation: 10 },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ringLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill
  },
  ringText: { ...typography.caption1, fontWeight: '600' },
  swipe: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 60,
    marginVertical: 10,
    borderRadius: radii.md
  }
})
