import React from 'react'
import { StyleSheet, View, type ColorValue } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'

/**
 * The wallet bar's Settings tab icon: the gear, with a dot while this profile has something to do
 * in its settings (useProfileToDo: no backup yet, or its yearly check is due).
 */
export function SettingsTabIcon({ color, size = 24, todo }: { color: ColorValue; size?: number; todo: boolean }) {
  const { colors } = useTheme()
  return (
    <View>
      <Ionicons name="settings-outline" size={size} color={color} />
      {todo ? <View style={[styles.dot, { backgroundColor: colors.accent, borderColor: colors.chromeSolid }]} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 }
})
