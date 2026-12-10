import { useEffect, useRef, useState } from 'react'
import { Dimensions, Keyboard, Platform, TextInput, useWindowDimensions } from 'react-native'
import { Gesture } from 'react-native-gesture-handler'
import { useSharedValue, useAnimatedStyle, withSpring, withTiming, useAnimatedReaction, runOnJS, cancelAnimation, Easing } from 'react-native-reanimated'
import type { EdgeInsets } from 'react-native-safe-area-context'
import { safeBottomInset, ADDRESS_BAR_HEIGHT, TOOLBAR_HEIGHT } from '@/shared/constants'
import { reaction } from 'mobx'
import uiStore from '@/stores/uiStore'

export function useAddressBarAnimation(
  insets: EdgeInsets,
  addressFocused: boolean,
  addressEditing: React.RefObject<boolean>,
  addressInputRef: React.RefObject<TextInput | null>,
  setAddressFocused: (v: boolean) => void,
  setAddressSuggestions: (v: any[]) => void,
  // Fires IMMEDIATELY when the right-swipe collapse gesture activates, so the
  // parent can flip its JS "collapsed" state right away (mounting the dot,
  // which then fades in via the shared collapse-progress value while the bar
  // simultaneously fades out — both on the UI thread, perfectly synchronized).
  onRequestCollapse: () => void = () => {},
  // Fires AFTER the collapse exit animation finishes (progress reached 1),
  // so the parent can unmount the bar wrapper that was kept rendered during
  // the exit. Lets the bar's fade/scale finish on the UI thread before the
  // JS-thread unmount.
  onCollapseAnimationEnd: () => void = () => {},
  // Fires when a left-swipe is detected on the header area while collapsed,
  // requesting the parent to expand the bar back. Always called via runOnJS.
  onRequestExpand: () => void = () => {},
  // While true (a finger is dragging the results, which hides the keyboard), a
  // keyboard hide leaves the results open instead of closing them.
  keepOpenOnHide?: React.RefObject<boolean>
) {
  // Keyboard state
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const iosSoftKeyboardShown = useRef(false)
  const keyboardHeight = useSharedValue(0)

  // AddressBar position animation — start at bottom (translateY = travelDistance)
  const addressBarAtTop = useSharedValue(false)
  // React-state mirror of addressBarAtTop for prop-driven components (e.g. MenuPopover)
  const [addressBarIsAtTop, setAddressBarIsAtTopState] = useState(false)
  // Single source of truth: mirror the JS boolean into uiStore too so Browser
  // can read it as an observer (WebView bottom inset + SwitchLoadingOverlay)
  // without taking it as a prop. Wherever the hook flips top<->bottom it goes
  // through here, keeping local state and the store in lockstep.
  const setAddressBarIsAtTop = (v: boolean) => {
    setAddressBarIsAtTopState(v)
    uiStore.setAddressBarAtTop(v)
  }

  const computeTravelDistance = (top: number, bottom: number) => {
    const screenHeight = Dimensions.get('window').height
    // at the bottom the address bar sits on top of the toolbar, Brave iOS–style
    return screenHeight - top - safeBottomInset(bottom) - ADDRESS_BAR_HEIGHT - TOOLBAR_HEIGHT
  }
  const initialTravelDistance = computeTravelDistance(insets.top, insets.bottom)
  // rotation and iPad window resizing change the height without changing the insets
  const { height: windowHeight } = useWindowDimensions()
  const addressBarTravelDistance = useSharedValue(initialTravelDistance)
  const addressBarTranslateY = useSharedValue(initialTravelDistance)
  // Track position before focus to restore it later
  const addressBarWasAtTopBeforeFocus = useRef(false)

  // Update travel distance and position when insets change
  useEffect(() => {
    const travelDistance = computeTravelDistance(insets.top, insets.bottom)
    addressBarTravelDistance.value = travelDistance
    if (addressBarAtTop.value) {
      addressBarTranslateY.value = 0
    } else {
      addressBarTranslateY.value = travelDistance
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insets.bottom, insets.top, windowHeight])

  // Android doesn't always report the keyboard closing (a submit that starts a
  // navigation, a slow device), which left the bar floating at the keyboard's
  // height; Keyboard.isVisible() stays stale then too. Only the bar's own keyboard
  // lifts it (see the listeners below), so once editing ends it always settles.
  useEffect(() => {
    if (addressFocused || Platform.OS !== 'android') return
    const t = setTimeout(() => {
      if (keyboardHeight.value !== 0) {
        setKeyboardVisible(Keyboard.isVisible())
        keyboardHeight.value = withSpring(0, { mass: 1, stiffness: 400, damping: 38 })
      }
    }, 450)
    return () => clearTimeout(t)
  }, [addressFocused])

  // Move address bar to bottom when focused, restore position when unfocused
  useEffect(() => {
    const travelDistance = addressBarTravelDistance.value
    if (addressFocused) {
      addressBarWasAtTopBeforeFocus.current = addressBarAtTop.value
      addressBarTranslateY.value = withSpring(travelDistance, {
        mass: 1,
        stiffness: 400,
        damping: 38
      })
      addressBarAtTop.value = false
    } else {
      if (addressBarWasAtTopBeforeFocus.current) {
        addressBarTranslateY.value = withSpring(0, {
          mass: 1,
          stiffness: 400,
          damping: 38
        })
        addressBarAtTop.value = true
      } else {
        addressBarTranslateY.value = withSpring(travelDistance, {
          mass: 1,
          stiffness: 400,
          damping: 38
        })
        addressBarAtTop.value = false
      }
    }
  }, [addressFocused])

  // Saved position and Settings-driven moves. The gesture stays the primary
  // way to move the bar; this restores the last choice at launch and lets the
  // Settings switch move it with the same spring.
  useEffect(() => {
    let cancelled = false
    const moveTo = (top: boolean, animated: boolean) => {
      const travelDistance = addressBarTravelDistance.value
      const target = top ? 0 : travelDistance
      addressBarTranslateY.value = animated ? withSpring(target, { mass: 1, stiffness: 400, damping: 38 }) : target
      addressBarAtTop.value = top
    }
    uiStore.loadSavedAddressBarAtTop().then(top => {
      if (!cancelled && top && !uiStore.addressFocused) moveTo(true, false)
    })
    const dispose = reaction(
      () => uiStore.addressBarPositionRequest,
      request => {
        if (request) moveTo(request.top, true)
      }
    )
    return () => {
      cancelled = true
      dispose()
    }
  }, [])

  // Single-fire guard so onUpdate doesn't spam runOnJS(onRequestCollapse) every frame
  const collapseFired = useSharedValue(false)

  // Collapse animation progress (0 = bar fully visible, 1 = dot fully visible).
  // Driven on the UI thread; both the bar's exit-style and the dot's entrance-
  // style read this single shared value so the cross-fade/morph is perfectly
  // synchronized with zero per-frame JS work. The parent flips its JS
  // "collapsed" state immediately at gesture activation (via onRequestCollapse)
  // and unmounts the now-invisible bar wrapper at animation end (via
  // onCollapseAnimationEnd).
  const addressBarCollapseProgress = useSharedValue(0)

  // Reset gesture/animation state to a known-good idle position.
  // Called when expanding the address bar after a collapse so the bar always
  // returns to a sane translateY and the collapse-guard can fire again, even
  // if onFinalize didn't run (e.g. the GestureDetector unmounted mid-gesture).
  //
  // IMPORTANT: cancelAnimation() first kills any in-flight withTiming on
  // addressBarCollapseProgress. Without this, the timing could race with the
  // direct assignment and leave the value mid-flight at a fractional progress
  // (e.g. 0.3). Fractional progress feeds into animatedAddressBarStyle's
  // opacity formula (1 - collapse*2) producing a fractional opacity that
  // triggers the documented iOS UIVisualEffectView bug — the LiquidGlassView's
  // blur effect snaps to fully transparent and stays disabled until the next
  // re-layout. This was the root cause of "pills randomly stuck transparent".
  const resetGestureState = () => {
    const travelDistance = addressBarTravelDistance.value
    cancelAnimation(addressBarTranslateY)
    cancelAnimation(addressBarCollapseProgress)
    if (addressBarAtTop.value) {
      addressBarTranslateY.value = withSpring(0, { mass: 1, stiffness: 400, damping: 38 })
    } else {
      addressBarTranslateY.value = withSpring(travelDistance, { mass: 1, stiffness: 400, damping: 38 })
    }
    collapseFired.value = false
    addressBarCollapseProgress.value = 0
  }

  // Vertical pan — moves bar between top and bottom.
  // failOffsetX ensures horizontal motion past 20px hands gesture off to horizontalPan.
  const verticalPan = Gesture.Pan()
    .activeOffsetY([-10, 10])
    .failOffsetX([-20, 20])
    .onUpdate(e => {
      const travelDistance = addressBarTravelDistance.value
      if (addressBarAtTop.value) {
        addressBarTranslateY.value = Math.max(0, Math.min(travelDistance, e.translationY))
      } else {
        addressBarTranslateY.value = Math.max(0, Math.min(travelDistance, travelDistance + e.translationY))
      }
    })
    .onEnd(e => {
      const travelDistance = addressBarTravelDistance.value
      const threshold = travelDistance / 3

      const shouldMoveToTop = !addressBarAtTop.value &&
        (Math.abs(e.translationY) > threshold || e.velocityY < -800)
      const shouldMoveToBottom = addressBarAtTop.value &&
        (e.translationY > threshold || e.velocityY > 800)

      if (shouldMoveToTop) {
        addressBarTranslateY.value = withSpring(0, {
          mass: 1, stiffness: 400, damping: 38, velocity: e.velocityY
        })
        addressBarAtTop.value = true
      } else if (shouldMoveToBottom) {
        addressBarTranslateY.value = withSpring(travelDistance, {
          mass: 1, stiffness: 400, damping: 38, velocity: e.velocityY
        })
        addressBarAtTop.value = false
      } else if (addressBarAtTop.value) {
        addressBarTranslateY.value = withSpring(0, { mass: 1, stiffness: 400, damping: 38 })
      } else {
        addressBarTranslateY.value = withSpring(travelDistance, { mass: 1, stiffness: 400, damping: 38 })
      }
    })

  // Horizontal pan — rightward swipe collapses the bar (works at top or bottom).
  // activeOffsetX(20) requires 20px rightward before activation.
  // failOffsetY([-15,15]) hands off to verticalPan if Y moves first.
  //
  // PERF: When the threshold is hit we drive the collapse animation entirely
  // on the UI thread (withTiming on addressBarCollapseProgress). The dot's
  // entrance and the bar's exit BOTH read this single shared value, so they
  // morph together with zero per-frame JS work.
  //
  // Lifecycle:
  //   1. Threshold crossed → runOnJS(onRequestCollapse) fires IMMEDIATELY so
  //      the parent flips its JS "collapsed" state. This mounts the dot
  //      (which starts at opacity 0 because progress is still ~0) and the
  //      parent also keeps the bar wrapper mounted in a "exit animating"
  //      mode so the bar's fade-out can play.
  //   2. withTiming(progress, 1) runs on the UI thread — both styles morph.
  //   3. On finish → runOnJS(onCollapseAnimationEnd) lets the parent unmount
  //      the now-invisible bar wrapper.
  const horizontalPan = Gesture.Pan()
    .activeOffsetX(20)
    .failOffsetY([-15, 15])
    .onUpdate(e => {
      if (collapseFired.value) return
      if (e.translationX > 30) {
        collapseFired.value = true
        // Flip JS state right away so the dot mounts and can fade in alongside
        // the bar's fade out (both driven by the same shared progress).
        runOnJS(onRequestCollapse)()
        addressBarCollapseProgress.value = withTiming(
          1,
          { duration: 240, easing: Easing.out(Easing.cubic) },
          finished => {
            if (finished) {
              runOnJS(onCollapseAnimationEnd)()
            }
          }
        )
      }
    })
    .onFinalize(() => {
      // Note: do NOT reset collapseFired here — once the collapse animation
      // has started we must wait for it to finish (and the JS state to flip)
      // before allowing another collapse. resetGestureState() clears the
      // guard when the bar is later expanded.
    })

  const addressBarPanGesture = Gesture.Race(horizontalPan, verticalPan)

  // Left-swipe expand gesture — active only while the bar is collapsed.
  // The parent renders a wide, transparent hit-target spanning the header
  // area (next to the always-present kebab) and wraps it in a GestureDetector
  // bound to this gesture. A left-pan past 20px triggers expand.
  //
  // The kebab's own tap (menu popover) is unaffected because the kebab is a
  // separate sibling with its own TouchableOpacity — and Pan won't activate
  // on a simple tap (it requires translation).
  const expandPan = Gesture.Pan()
    .activeOffsetX(-20)
    .failOffsetY([-15, 15])
    .onStart(() => {
      runOnJS(onRequestExpand)()
    })

  // Sync addressBarAtTop SharedValue → React state for prop-driven components
  useAnimatedReaction(
    () => addressBarAtTop.value,
    (current, previous) => {
      if (current !== previous) {
        runOnJS(setAddressBarIsAtTop)(current)
      }
    }
  )

  // Animated style for AddressBar wrapper.
  //
  // While addressBarCollapseProgress animates 0 → 1 (UI thread), the bar
  // *morphs* toward the dot's anchor (bottom-right): rightward translation
  // paired with a strong scale-down so the bar visually converges into the
  // dot's footprint.
  //
  // CRITICAL: this wrapper contains LiquidGlassView pills (back/forward, URL,
  // kebab — each is a UIVisualEffectView on iOS). Apple's UIVisualEffectView
  // has a long-standing rendering bug where animating its parent's opacity
  // to fractional values (or interrupting such an animation mid-flight) can
  // cause the visual effect to snap to fully transparent and STICK there.
  // That was the reported "pills randomly stuck transparent" bug.
  //
  // Mitigation: we no longer fade the wrapper with a fractional opacity ramp.
  // Instead we use a BINARY opacity step (1 → 0) tied to a single progress
  // threshold. The scale-shrink + translate-right gives the perceptual
  // morph; the dot's own opacity fade-in (mounted on a separate, freshly
  // mounted wrapper) provides the cross-fade. The wrapper never settles at
  // a stable fractional opacity, so the UIVisualEffectView effect is never
  // left in the broken intermediate state.
  const animatedAddressBarStyle = useAnimatedStyle(() => {
    // The toolbar is under the keyboard while typing, so the bar rises by the
    // keyboard height less the toolbar it was already sitting above.
    const keyboardOffset =
      addressBarAtTop.value || keyboardHeight.value <= 0 ? 0 : -Math.max(0, keyboardHeight.value - TOOLBAR_HEIGHT)
    const collapse = addressBarCollapseProgress.value
    // NO opacity key — the wrapper stays FULLY OPAQUE for the entire collapse.
    // Why: the bar unmounts at the end of the collapse animation. If it were at
    // opacity 0 (even via a binary step) when it unmounts, its LiquidGlass pills
    // return a DISABLED UIVisualEffectView to Fabric's recycler pool; after a few
    // hide/unhide cycles a later expand reuses one of those pooled disabled views
    // and the pill renders transparent (the cumulative "sticks after N cycles"
    // bug). Hiding via transform only (scale → ~0 + translate) never touches the
    // effect layer, so pills always unmount enabled and the pool stays clean.
    return {
      transform: [
        { translateY: addressBarTranslateY.value + keyboardOffset },
        // Small rightward nudge; the bulk of the rightward bias comes from
        // transformOrigin:'right center' on chromeWrapper so the bar tucks into
        // the ... menu button as it shrinks.
        { translateX: collapse * 20 },
        { scale: 1 - collapse * 0.95 }
      ]
    }
  })

  // Animated style for the always-mounted kebab (...) pill.
  //
  // The kebab lives OUTSIDE the collapsing portion of the address bar — it's
  // a persistent UI element that stays visible regardless of collapse state.
  // It still needs to follow the bar's vertical position (top vs bottom) and
  // keyboard offset so it sits aligned with the URL pill, but it must NEVER
  // animate opacity / scale / translateX with the collapse progress.
  //
  // CRITICAL: this style intentionally OMITS any reference to
  // addressBarCollapseProgress. The kebab's GlassPill is a LiquidGlassView
  // (UIVisualEffectView on iOS) and any fractional-opacity / interrupted
  // opacity transition on an ancestor can stick the visual effect transparent
  // (Apple's well-known UIVisualEffectView bug). By keeping the kebab's
  // ancestor style at opacity = 1 always (no opacity key emitted at all), we
  // guarantee its blur stays alive across collapse cycles.
  const animatedKebabStyle = useAnimatedStyle(() => {
    const keyboardOffset = addressBarAtTop.value ? 0 : -keyboardHeight.value
    return {
      transform: [
        { translateY: addressBarTranslateY.value + keyboardOffset }
      ]
    }
  })

  // Animated style for MenuPopover wrapper.
  // progress = 0 when bar is at bottom, 1 when at top.
  // translateY slides from 0 (bottom) to insets.top (top) so that:
  //   - bottom position: { bottom: safeBottom } card bottom == bar bottom
  //   - top position:    { top: 0 }            card top    == bar top
  const animatedMenuPopoverStyle = useAnimatedStyle(() => {
    const travelDistance = addressBarTravelDistance.value
    const progress = travelDistance > 0 ? 1 - addressBarTranslateY.value / travelDistance : 0
    return {
      transform: [{ translateY: insets.top * progress }]
    }
  })

  // Keyboard show/hide listeners
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const showSub = Keyboard.addListener(showEvent, e => {
      setKeyboardVisible(true)
      // Only the address bar's own keyboard lifts the bar. A keyboard for a field in the page,
      // or for the system find bar, leaves it where it is (under the keyboard, as in Safari),
      // instead of covering the page right above what you're typing.
      const typingInBar = addressEditing.current || !!addressInputRef.current?.isFocused() || uiStore.addressFocused
      if (!typingInBar) return
      if (Platform.OS === 'ios') iosSoftKeyboardShown.current = true
      keyboardHeight.value = withSpring(e.endCoordinates.height, {
        mass: 1,
        stiffness: 400,
        damping: 38
      })
    })
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false)
      keyboardHeight.value = withSpring(0, {
        mass: 1,
        stiffness: 400,
        damping: 38
      })
      const shouldHandleHide = Platform.OS === 'ios' ? iosSoftKeyboardShown.current : true
      setTimeout(() => {
        if (keepOpenOnHide?.current) {
          // the results stay up; the keyboard just got out of the way
        } else if (shouldHandleHide && (addressEditing.current || addressInputRef.current?.isFocused())) {
          addressEditing.current = false
          setAddressFocused(false)
          setAddressSuggestions([])
          addressInputRef.current?.blur()
        }
        if (Platform.OS === 'ios') iosSoftKeyboardShown.current = false
      }, 50)
    })
    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [])

  return {
    keyboardVisible,
    addressBarPanGesture,
    expandPan,
    animatedAddressBarStyle,
    animatedMenuPopoverStyle,
    animatedKebabStyle,
    addressBarCollapseProgress,
    addressBarIsAtTop,
    resetGestureState
  }
}
