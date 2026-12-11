/**
 * Motion for the empty-state illustrations: Reanimated 4 CSS keyframes, run on
 * the UI thread on both platforms. Same technique as BSV Wallet's src/ui/motion
 * (plain views on a `css.keyframes` loop), tuned slower and calmer so the art
 * never pulls the eye away from the words and the button under it.
 *
 * Every loop shares one of two beats (LOOP_MS / SLOW_MS) so the pieces of a
 * picture keep time with each other. Under Reduce Motion nothing animates:
 * use `loop()`, which returns null when motion is reduced.
 */
import { css, cubicBezier, steps, useReducedMotion } from 'react-native-reanimated'

export const EASE_OUT = cubicBezier(0.22, 1, 0.36, 1)
export const EASE_IN_OUT = cubicBezier(0.65, 0, 0.35, 1)

/** one beat for the pictures that tell a small story */
export const LOOP_MS = 4800
/** a slower beat for ambient drift */
export const SLOW_MS = 6400

/** a card breathing: drifts up a few points and back */
export const floatY = css.keyframes({
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -5 }] },
  '100%': { transform: [{ translateY: 0 }] }
})

/** a card arriving on top of the stack, staying, then leaving to make room */
export const cardArrive = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -26 }, { scale: 0.94 }] },
  '14%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '78%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '92%': { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.98 }] },
  '100%': { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.98 }] }
})

/** a skeleton line being written out from the left */
export const lineWrite = css.keyframes({
  '0%': { transform: [{ scaleX: 0 }] },
  '24%': { transform: [{ scaleX: 1 }] },
  '82%': { transform: [{ scaleX: 1 }] },
  '96%': { transform: [{ scaleX: 0 }] },
  '100%': { transform: [{ scaleX: 0 }] }
})

/** a bookmark ribbon dropping onto a page's corner */
export const ribbonDrop = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -22 }] },
  '18%': { opacity: 1, transform: [{ translateY: 2 }] },
  '24%': { opacity: 1, transform: [{ translateY: 0 }] },
  '80%': { opacity: 1, transform: [{ translateY: 0 }] },
  '94%': { opacity: 0, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: -22 }] }
})

/** a small mark popping in after the main motion lands */
export const popIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.4 }] },
  '22%': { opacity: 0, transform: [{ scale: 0.4 }] },
  '32%': { opacity: 1, transform: [{ scale: 1.12 }] },
  '38%': { opacity: 1, transform: [{ scale: 1 }] },
  '80%': { opacity: 1, transform: [{ scale: 1 }] },
  '92%': { opacity: 0, transform: [{ scale: 0.9 }] },
  '100%': { opacity: 0, transform: [{ scale: 0.4 }] }
})

/** a chip sliding in from the right, staying, sliding back out */
export const chipIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateX: 24 }] },
  '14%': { opacity: 1, transform: [{ translateX: 0 }] },
  '80%': { opacity: 1, transform: [{ translateX: 0 }] },
  '94%': { opacity: 0, transform: [{ translateX: 0 }] },
  '100%': { opacity: 0, transform: [{ translateX: 24 }] }
})

/** a switch's knob moving to "on" */
export const knobOn = css.keyframes({
  '0%': { transform: [{ translateX: 0 }] },
  '30%': { transform: [{ translateX: 0 }] },
  '40%': { transform: [{ translateX: 10 }] },
  '82%': { transform: [{ translateX: 10 }] },
  '92%': { transform: [{ translateX: 0 }] },
  '100%': { transform: [{ translateX: 0 }] }
})

/** a dot travelling along a link and back */
export const travel = (distance: number) =>
  css.keyframes({
    '0%': { opacity: 0, transform: [{ translateX: 0 }] },
    '10%': { opacity: 1, transform: [{ translateX: 0 }] },
    '45%': { opacity: 1, transform: [{ translateX: distance }] },
    '55%': { opacity: 0, transform: [{ translateX: distance }] },
    '100%': { opacity: 0, transform: [{ translateX: 0 }] }
  })

/** a ring spreading out from a point and fading */
export const ripple = css.keyframes({
  '0%': { opacity: 0.5, transform: [{ scale: 0.6 }] },
  '70%': { opacity: 0, transform: [{ scale: 1.8 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.8 }] }
})

/** a magnifier searching back and forth across a page */
export const sweep = css.keyframes({
  '0%': { transform: [{ translateX: -34 }, { translateY: 6 }, { rotate: '-8deg' }] },
  '50%': { transform: [{ translateX: 34 }, { translateY: -6 }, { rotate: '8deg' }] },
  '100%': { transform: [{ translateX: -34 }, { translateY: 6 }, { rotate: '-8deg' }] }
})

/** a row of a list fading in and out, as if looked for and not found */
export const fadeHint = css.keyframes({
  '0%': { opacity: 0.35 },
  '50%': { opacity: 0.12 },
  '100%': { opacity: 0.35 }
})

/** a band of light crossing the glass now and then (rests off-card) */
export const glint = css.keyframes({
  '0%': { transform: [{ translateX: -160 }, { rotate: '20deg' }] },
  '70%': { transform: [{ translateX: -160 }, { rotate: '20deg' }] },
  '100%': { transform: [{ translateX: 220 }, { rotate: '20deg' }] }
})

/** a fingertip tap: a ring that lands, presses and fades */
export const tap = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 1.6 }] },
  '24%': { opacity: 0, transform: [{ scale: 1.6 }] },
  '32%': { opacity: 0.9, transform: [{ scale: 1 }] },
  '38%': { opacity: 0.9, transform: [{ scale: 0.85 }] },
  '48%': { opacity: 0, transform: [{ scale: 1.3 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.3 }] }
})

/** a small menu popping open, then closing once its row is chosen */
export const menuOpen = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.92 }] },
  '10%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '44%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '54%': { opacity: 0, transform: [{ translateY: 4 }, { scale: 0.96 }] },
  '100%': { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.92 }] }
})

/** the chosen menu row lighting up under the tap */
export const rowPick = css.keyframes({
  '0%': { opacity: 0 },
  '32%': { opacity: 0 },
  '36%': { opacity: 1 },
  '50%': { opacity: 1 },
  '56%': { opacity: 0 },
  '100%': { opacity: 0 }
})

/** something that appears once the menu has done its job, and stays */
export const afterMenu = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -18 }] },
  '50%': { opacity: 0, transform: [{ translateY: -18 }] },
  '60%': { opacity: 1, transform: [{ translateY: 1 }] },
  '64%': { opacity: 1, transform: [{ translateY: 0 }] },
  '90%': { opacity: 1, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: 0 }] }
})

/** a confirmation chip popping in after the main action lands */
export const chipConfirm = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '62%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '70%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '74%': { opacity: 1, transform: [{ scale: 1 }] },
  '90%': { opacity: 1, transform: [{ scale: 1 }] },
  '100%': { opacity: 0, transform: [{ scale: 0.9 }] }
})

/** a word being typed: the clip around it widens letter by letter */
export const typeIn = (width: number) =>
  css.keyframes({
    '0%': { width: 0 },
    '40%': { width },
    '86%': { width },
    '94%': { width: 0 },
    '100%': { width: 0 }
  })
/** easing for typeIn: one step per letter */
export const typeSteps = (letters: number) => steps(Math.max(1, letters))

/** a text cursor blinking */
export const caretBlink = css.keyframes({
  '0%': { opacity: 1 },
  '49%': { opacity: 1 },
  '50%': { opacity: 0 },
  '100%': { opacity: 0 }
})

/** the results badge landing after the search finishes typing */
export const resultLand = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.5 }] },
  '44%': { opacity: 0, transform: [{ scale: 0.5 }] },
  '52%': { opacity: 1, transform: [{ scale: 1.15 }] },
  '56%': { opacity: 1, transform: [{ scale: 1 }] },
  '86%': { opacity: 1, transform: [{ scale: 1 }] },
  '94%': { opacity: 0, transform: [{ scale: 0.9 }] },
  '100%': { opacity: 0, transform: [{ scale: 0.5 }] }
})

/** label crossfade timed with knobOn: the "before" word leaves as the knob moves */
export const labelBefore = css.keyframes({
  '0%': { opacity: 1 },
  '32%': { opacity: 1 },
  '38%': { opacity: 0 },
  '84%': { opacity: 0 },
  '90%': { opacity: 1 },
  '100%': { opacity: 1 }
})
/** …and the "after" word arrives */
export const labelAfter = css.keyframes({
  '0%': { opacity: 0 },
  '34%': { opacity: 0 },
  '40%': { opacity: 1 },
  '82%': { opacity: 1 },
  '88%': { opacity: 0 },
  '100%': { opacity: 0 }
})

/** a timeline rail filling down as visits arrive */
export const railFill = css.keyframes({
  '0%': { transform: [{ scaleY: 0 }] },
  '30%': { transform: [{ scaleY: 1 }] },
  '84%': { transform: [{ scaleY: 1 }] },
  '96%': { transform: [{ scaleY: 0 }] },
  '100%': { transform: [{ scaleY: 0 }] }
})

/** a card in a stack arriving in turn: `slot` 0..2 staggers it within the beat */
export const stackArrive = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -20 }, { scale: 0.95 }] },
  '12%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '80%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  '92%': { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.98 }] },
  '100%': { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.98 }] }
})

/** a payment dropping into a tray, settling, then fading (desktop's dropIn) */
export const dropIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -28 }] },
  '10%': { opacity: 0, transform: [{ translateY: -28 }] },
  '26%': { opacity: 1, transform: [{ translateY: 2 }] },
  '30%': { opacity: 1, transform: [{ translateY: 0 }] },
  '78%': { opacity: 1, transform: [{ translateY: 0 }] },
  '92%': { opacity: 0, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: 0 }] }
})

/** a signal flickering out twice, then holding (rests fully shown) */
export const flicker = css.keyframes({
  '0%': { opacity: 1 },
  '56%': { opacity: 1 },
  '62%': { opacity: 0.3 },
  '68%': { opacity: 1 },
  '74%': { opacity: 0.3 },
  '82%': { opacity: 1 },
  '100%': { opacity: 1 }
})

/** a scan line sweeping down `distance` points once, then gone until the next beat (rests hidden) */
export const scanDown = (distance: number) =>
  css.keyframes({
    '0%': { opacity: 0, transform: [{ translateY: 0 }] },
    '6%': { opacity: 1, transform: [{ translateY: 0 }] },
    '44%': { opacity: 1, transform: [{ translateY: distance }] },
    '52%': { opacity: 0, transform: [{ translateY: distance }] },
    '100%': { opacity: 0, transform: [{ translateY: distance }] }
  })

/** a hand waving hello: a few quick tilts, then still until the next beat (rests upright) */
export const wave = css.keyframes({
  '0%': { transform: [{ rotate: '0deg' }] },
  '8%': { transform: [{ rotate: '16deg' }] },
  '16%': { transform: [{ rotate: '-10deg' }] },
  '24%': { transform: [{ rotate: '14deg' }] },
  '32%': { transform: [{ rotate: '-6deg' }] },
  '40%': { transform: [{ rotate: '0deg' }] },
  '100%': { transform: [{ rotate: '0deg' }] }
})

type Keyframes = ReturnType<typeof css.keyframes>

/**
 * A looping CSS animation style, or null under Reduce Motion (the picture then
 * holds its resting frame, which every illustration is drawn to read well in).
 */
export function useLoop() {
  const reduced = useReducedMotion()
  return (
    name: Keyframes,
    { duration = LOOP_MS, delay = 0, easing = EASE_IN_OUT }: { duration?: number; delay?: number; easing?: any } = {}
  ) =>
    reduced
      ? null
      : {
          animationName: name,
          animationDuration: duration,
          animationDelay: delay,
          animationIterationCount: 'infinite' as const,
          // hold the first frame through the delay, so staggered pieces don't flash in early
          animationFillMode: 'backwards' as const,
          animationTimingFunction: easing
        }
}
