/**
 * Landscape pictures for the Pay and Get paid choices (desktop's PayTabArt): your
 * wallet and a person, joined by a dashed link, a coin travelling along it.
 * Pay: wallet on the left, the coin leaves for the person and a "−" chip pops in.
 * Get paid: the person on the left, the coin lands in your wallet and a green "+"
 * chip pops in. Both read left to right. They move only when `active` (and never
 * under reduced motion); otherwise they rest on their still frame.
 */
import React, { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { ArtChip, ArtDot, ArtStage, GlassCard, SoftGlow, useArtInk } from './Glass'
import { popIn, travel, useLoop } from './motion'

const W = 220
const H = 60
const LINK_LEFT = 74
const LINK_WIDTH = 72

function Wallet() {
  const c = useArtInk()
  return (
    <GlassCard width={56} height={42} radius={12}>
      <View style={styles.fill}>
        <Ionicons name="wallet-outline" size={22} color={c.ink} />
      </View>
    </GlassCard>
  )
}

function Scene({ kind, active }: { kind: 'pay' | 'receive'; active: boolean }) {
  const c = useArtInk()
  const loop = useLoop()
  const along = useMemo(() => travel(LINK_WIDTH - 4), [])
  const left = kind === 'pay' ? <Wallet /> : <ArtDot icon="person" size={38} />
  const right = kind === 'pay' ? <ArtDot icon="person" size={38} solid /> : <Wallet />
  const moving = active ? loop(along, { duration: 2600 }) : null
  return (
    <ArtStage width={W} height={H}>
      <SoftGlow frame={{ left: 40, top: 0, width: 140, height: 60 }} opacity={0.06} />
      <View style={[styles.end, { left: 14 }]}>{left}</View>
      {/* the link */}
      <View style={[styles.link, { borderTopColor: c.line }]} />
      {/* the coin on its way */}
      <Animated.View
        style={[
          styles.coin,
          { backgroundColor: c.ink, boxShadow: `0 2px 6px ${c.shadow}`, opacity: moving ? 1 : 0 },
          moving
        ]}
      />
      <View style={[styles.end, { left: LINK_LEFT + LINK_WIDTH + 4 }]}>{right}</View>
      {/* the amount, over the middle of the link */}
      <View style={styles.amount}>
        <Animated.View style={active ? loop(popIn, { duration: 2600, delay: 300 }) : null}>
          <ArtChip
            word={kind === 'pay' ? '−500' : '+500'}
            arrow={kind === 'pay' ? 'out' : 'in'}
            height={18}
            solid={kind === 'pay'}
            tone={kind === 'pay' ? undefined : 'in'}
          />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

export const PayTabArt = ({ active = true }: { active?: boolean }) => <Scene kind="pay" active={active} />
export const GetPaidTabArt = ({ active = true }: { active?: boolean }) => <Scene kind="receive" active={active} />

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  end: { position: 'absolute', top: 9, width: 56, height: 42, alignItems: 'center', justifyContent: 'center' },
  link: { position: 'absolute', left: LINK_LEFT, top: 30, width: LINK_WIDTH, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed' },
  coin: { position: 'absolute', left: LINK_LEFT - 4, top: 24, width: 13, height: 13, borderRadius: 6.5 },
  amount: { position: 'absolute', left: LINK_LEFT, width: LINK_WIDTH, top: 2, alignItems: 'center' }
})
