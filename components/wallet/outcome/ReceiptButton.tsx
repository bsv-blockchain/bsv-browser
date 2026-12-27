import React from 'react'
import { ActivityIndicator, Text, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme, typography } from '@bsv/expo-wallet-toolbox'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'

interface Props {
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'plain'
  size?: 'medium' | 'large'
  fullWidth?: boolean
  loading?: boolean
  disabled?: boolean
  haptic?: 'tap'
  icon?: React.ComponentProps<typeof Ionicons>['name']
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'large',
  fullWidth,
  loading,
  disabled,
  haptic,
  icon,
  accessibilityLabel,
  style
}: Props) {
  const { colors } = useTheme()
  const color = variant === 'primary' ? colors.textOnAccent : colors.textPrimary
  const backgroundColor =
    variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.fillSecondary : 'transparent'
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      haptic={haptic}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          alignSelf: fullWidth ? 'stretch' : 'center',
          borderRadius: 12,
          minWidth: 44,
          minHeight: size === 'large' ? 52 : 44,
          paddingHorizontal: 16,
          paddingVertical: 6,
          backgroundColor,
          opacity: disabled ? 0.45 : 1
        },
        style
      ]}
    >
      {loading ? <ActivityIndicator color={color} /> : icon && <Ionicons name={icon} size={19} color={color} />}
      <Text
        style={[
          size === 'large' ? typography.headline : typography.subhead,
          { color, fontWeight: '600', flexShrink: 1, textAlign: 'center' }
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  )
}
