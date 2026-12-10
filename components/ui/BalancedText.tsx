/**
 * CSS `text-wrap: balance` for React Native, which has no equivalent (Android's
 * textBreakStrategy="balanced" only evens out paragraphs, and iOS has nothing).
 *
 * Same idea as the browser algorithm: lay the text out at full width to learn
 * its line count, then narrow it to the smallest width that keeps that many
 * lines, so the lines come out close to equal instead of one long line and a
 * short orphan. A hidden copy does the measuring, binary-searching the width
 * over a few layout passes; the visible text only changes once, to the answer.
 */
import React, { useCallback, useState } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent, type TextLayoutEvent, type TextProps } from 'react-native'

const STEPS = 7 // binary-search passes: ~1% of the width

export function BalancedText(props: TextProps) {
  const [available, setAvailable] = useState(0)
  const text = typeof props.children === 'string' ? props.children : React.Children.toArray(props.children).join('')
  const flat = StyleSheet.flatten(props.style) || {}
  const align = flat.textAlign === 'center' ? 'center' : flat.textAlign === 'right' ? 'flex-end' : 'flex-start'

  // a maxWidth in the style caps the search too, or every width above it looks the same
  const cap = typeof flat.maxWidth === 'number' ? flat.maxWidth : Infinity
  const onContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.floor(Math.min(e.nativeEvent.layout.width, cap))
    setAvailable(prev => (prev === w ? prev : w))
  }, [cap])

  return (
    <View onLayout={onContainerLayout} style={{ alignSelf: 'stretch', alignItems: align }}>
      {/* keyed: new text or new space starts a fresh measurement */}
      <Balancer key={`${available}|${text}`} available={available} {...props} />
    </View>
  )
}

function Balancer({ available, style, children, ...rest }: TextProps & { available: number }) {
  const [targetLines, setTargetLines] = useState(0)
  const [range, setRange] = useState<[number, number] | null>(null) // [fits, too narrow]
  const [probe, setProbe] = useState(available)
  const [width, setWidth] = useState<number | undefined>(undefined)
  const [step, setStep] = useState(0)

  const onProbeLayout = (e: TextLayoutEvent) => {
    const lines = e.nativeEvent.lines.length
    if (!available || !probe) return
    if (!targetLines) {
      // first pass, full width: one line needs no balancing
      if (lines <= 1) {
        setStep(STEPS)
        return
      }
      setTargetLines(lines)
      const low = available / lines // narrower than this can't hold the text in `lines` lines
      setRange([available, low])
      setProbe(Math.round((available + low) / 2))
      return
    }
    if (!range || step >= STEPS) return
    const [fits, tooNarrow] = range
    const next: [number, number] = lines <= targetLines ? [probe, tooNarrow] : [fits, probe]
    const nextStep = step + 1
    setStep(nextStep)
    setRange(next)
    if (nextStep >= STEPS || next[0] - next[1] < 2) {
      setWidth(Math.ceil(next[0]) + 1)
      setStep(STEPS)
    } else {
      setProbe(Math.round((next[0] + next[1]) / 2))
    }
  }

  return (
    <>
      <Text {...rest} style={[style, width ? { maxWidth: width } : null]}>
        {children}
      </Text>
      {/* the measuring copy: invisible, out of the layout and out of VoiceOver */}
      {available > 0 && step < STEPS ? (
        <Text
          style={[style, styles.probe, { width: probe }]}
          onTextLayout={onProbeLayout}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {children}
        </Text>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', opacity: 0, left: 0, top: 0 }
})
