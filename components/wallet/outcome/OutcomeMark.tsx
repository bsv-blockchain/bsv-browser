import React, { useEffect, useId } from 'react'
import { ActivityIndicator, View } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import Animated, {
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming
} from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox'
import { checkPath, completed, gradient, motion, type PaymentState } from './outcomePolicy'

const Ring = Animated.createAnimatedComponent(Circle)
const Check = Animated.createAnimatedComponent(Path)

export function OutcomeMark({ state }: { state: PaymentState }) {
  const { colors } = useTheme()
  const id = 'receipt' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const reduced = useReducedMotion()
  const success = completed(state)
  const ring = useSharedValue(reduced ? 0 : 252)
  const check = useSharedValue(reduced ? 0 : 54)
  useEffect(() => {
    if (!success || reduced) return
    ring.value = withTiming(0, { duration: motion.ring })
    check.value = withDelay(motion.ring, withTiming(0, { duration: motion.check }))
  }, [success, reduced, ring, check])
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: ring.value }))
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: check.value }))
  const ink = state === 'failed' ? colors.error : state === 'confirming' ? colors.textSecondary : colors.warning
  const paint = 'url(#' + id + ')'
  const path =
    state === 'offline' ? 'M44 23V45L57 53' : state === 'failed' ? 'M31 31L57 57M31 57L57 31' : 'M44 25V47 M44 61v1'
  return (
    <View accessible={false} style={{ width: 68, height: 68, alignItems: 'center', justifyContent: 'center' }}>
      {state === 'confirming' && !reduced ? (
        <ActivityIndicator size="large" color={ink} />
      ) : (
        <Svg width={68} height={68} viewBox="-8 -8 104 104" fill="none">
          {success ? (
            <>
              <Defs>
                <LinearGradient id={id} x1="0%" y1="0%" x2="95%" y2="75%">
                  {gradient.map((color, i) => (
                    <Stop key={color} offset={i / 3} stopColor={color} />
                  ))}
                </LinearGradient>
              </Defs>
              <Ring
                animatedProps={ringProps}
                cx={44}
                cy={44}
                r={40}
                rotation={-90}
                origin="44,44"
                stroke={paint}
                strokeLinecap="round"
                strokeWidth={5}
                strokeDasharray={[252, 252]}
              />
              <Check
                animatedProps={checkProps}
                d={checkPath}
                stroke={paint}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={6}
                strokeDasharray={[54, 54]}
              />
            </>
          ) : (
            <>
              <Circle cx={44} cy={44} r={40} stroke={ink} strokeWidth={4} />
              <Path
                d={state === 'confirming' ? 'M27 44H61' : path}
                stroke={ink}
                strokeLinecap="round"
                strokeWidth={5}
              />
            </>
          )}
        </Svg>
      )}
    </View>
  )
}
