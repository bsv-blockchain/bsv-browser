import { ThemedSwitch } from '@bsv/expo-wallet-toolbox/ui/components/ui/ThemedSwitch'
import React from 'react'
import type { Ionicons } from '@expo/vector-icons'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'

/** A settings row with a switch on the right (ThemedSwitch: the text colour when on). */
export function SwitchRow({
  label,
  subtitle,
  icon,
  value,
  onChange,
  disabled,
  isLast,
  subtitleLines
}: {
  label: string
  subtitle?: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  value: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  isLast?: boolean
  subtitleLines?: number
}) {
  return (
    <ListRow
      label={label}
      subtitle={subtitle}
      subtitleLines={subtitleLines}
      icon={icon}
      showChevron={false}
      isLast={isLast}
      trailing={
        <ThemedSwitch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          accessibilityLabel={label}
        />
      }
    />
  )
}
