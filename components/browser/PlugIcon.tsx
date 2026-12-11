/**
 * Lucide's "plug" (ISC licence), the Connections icon bitcoin-sv-wallet uses.
 * Ionicons has no plug, so it's drawn here with the same paths and stroke.
 */
import React from 'react'
import Svg, { Path } from 'react-native-svg'

export function PlugIcon({ size = 24, color, strokeWidth = 2 }: { size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M12 22v-5" />
      <Path d="M15 8V2" />
      <Path d="M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z" />
      <Path d="M9 8V2" />
    </Svg>
  )
}
