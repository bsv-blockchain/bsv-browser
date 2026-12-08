import React from 'react'
import { Switch } from 'react-native'
import type { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'

/** A settings row with a switch on the right (blue when on: switches are one of blue's three uses). */
export function SwitchRow({
  label,
  subtitle,
  icon,
  value,
  onChange,
  disabled,
  isLast
}: {
  label: string
  subtitle?: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  value: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  isLast?: boolean
}) {
  const { colors } = useTheme()
  return (
    <ListRow
      label={label}
      subtitle={subtitle}
      icon={icon}
      showChevron={false}
      isLast={isLast}
      trailing={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.info, false: undefined }}
          accessibilityLabel={label}
        />
      }
    />
  )
}
