/**
 * The bottom toolbar, Brave iOS–style: Back, Share, Search, Tabs (with the
 * count) and Menu — Forward joins Back only when there is somewhere to go
 * forward to, always at the bottom edge whether the address bar sits on
 * top of it or at the top of the screen. Hidden while typing and while a page
 * is scrolled into the compact view.
 *
 * Long-press Back or Forward for that direction's history, as before.
 */
import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { BlurChrome } from '@bsv/expo-wallet-toolbox/ui/components/ui/BlurChrome'
import tabStore from '@/stores/TabStore'
import { TOOLBAR_HEIGHT } from '@/shared/constants'
import { useGlassColors } from '@/components/browser/GlassPill'

type Props = {
  safeBottom: number
  canGoBack: boolean
  canGoForward: boolean
  onBack: () => void
  onBackLongPress: () => void
  onForward: () => void
  onForwardLongPress: () => void
  canShare: boolean
  onShare: () => void
  onSearch: () => void
  onTabs: () => void
  /** New tab, new private tab, close this tab (Chrome / Safari) */
  onTabsLongPress?: () => void
  onMenu: () => void
}

function ToolbarButton({
  icon,
  label,
  onPress,
  onLongPress,
  disabled,
  children
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
  onLongPress?: () => void
  disabled?: boolean
  children?: React.ReactNode
}) {
  const gc = useGlassColors()
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={disabled ? undefined : onPress}
      onLongPress={disabled ? undefined : onLongPress}
      delayLongPress={350}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      {children ?? <Ionicons name={icon!} size={23} color={disabled ? gc.quaternary : gc.accent} />}
    </TouchableOpacity>
  )
}

function BrowserToolbarBase({
  safeBottom,
  canGoBack,
  canGoForward,
  onBack,
  onBackLongPress,
  onForward,
  onForwardLongPress,
  canShare,
  onShare,
  onSearch,
  onTabs,
  onTabsLongPress,
  onMenu
}: Props) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const gc = useGlassColors()
  const count = tabStore.tabs.length

  return (
    <BlurChrome
      style={[
        styles.bar,
        { paddingBottom: safeBottom, borderTopColor: colors.separator, height: TOOLBAR_HEIGHT + safeBottom }
      ]}
    >
      <View style={styles.row}>
        <ToolbarButton
          icon="chevron-back"
          label={t('back')}
          onPress={onBack}
          onLongPress={onBackLongPress}
          disabled={!canGoBack}
        />
        {canGoForward ? (
          <ToolbarButton
            icon="chevron-forward"
            label={t('a11y_forward')}
            onPress={onForward}
            onLongPress={onForwardLongPress}
          />
        ) : null}
        <ToolbarButton icon="share-outline" label={t('share')} onPress={onShare} disabled={!canShare} />
        <ToolbarButton icon="search" label={t('a11y_address_bar')} onPress={onSearch} />
        <ToolbarButton label={t('a11y_tab_count', { count })} onPress={onTabs} onLongPress={onTabsLongPress}>
          <View style={[styles.tabsBox, { borderColor: gc.accent }]}>
            <Text style={[styles.tabsCount, { color: gc.accent }]} allowFontScaling={false}>
              {count > 99 ? '∞' : count}
            </Text>
          </View>
        </ToolbarButton>
        <ToolbarButton icon="ellipsis-horizontal" label={t('a11y_more_options')} onPress={onMenu} />
      </View>
    </BlurChrome>
  )
}

export const BrowserToolbar = observer(BrowserToolbarBase)

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 21,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  row: {
    height: TOOLBAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around'
  },
  button: {
    width: 56,
    height: TOOLBAR_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabsBox: {
    minWidth: 22,
    height: 22,
    borderWidth: 1.8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  tabsCount: { fontSize: 12, fontWeight: '700' }
})
