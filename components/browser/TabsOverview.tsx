import React from 'react'
import { pinToast } from '@/utils/undoToasts'
import {
  Animated,
  Dimensions,
  FlatList,
  InteractionManager,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  TextInput,
  TouchableWithoutFeedback,
  View
} from 'react-native'
import Reanimated, { FadeInDown, css, useReducedMotion } from 'react-native-reanimated'

const gridIn = css.keyframes({
  from: { opacity: 0, transform: [{ scale: 1.06 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] }
})
import { Ionicons } from '@expo/vector-icons'
import { Swipeable } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { BlurChrome } from '@bsv/expo-wallet-toolbox/ui/components/ui/BlurChrome'
import { IconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/IconButton'
import { spacing, radii } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { springs, durations } from '@bsv/expo-wallet-toolbox/core/theme/motion'
import tabStore from '@/stores/TabStore'
import bookmarkStore from '@/stores/BookmarkStore'
import i18n from '@/context/i18n/browserTranslations'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import type { Tab } from '@/shared/types/browser'
import { isDefaultHomepage } from '@/shared/constants'
import { HomeTabPreview } from '@/components/browser/HomeHero'

const kNEW_TAB_URL = 'about:blank'

/** A new tab or the default homepage: both show the native home page, so both get its preview and name. */
const isHomeTab = (tab: Tab) => tab.url === kNEW_TAB_URL || isDefaultHomepage(tab.url)

interface TabsOverviewProps {
  onDismiss: () => void
  setAddressFocused: (focused: boolean) => void
  onNewTab?: () => void
  onNewPrivateTab?: () => void
}

/** Whether closing this tab can be undone (private tabs and blank tabs aren't kept). */
const isReopenable = (tab: Tab) => !tab.isPrivate && !!tab.url && !isHomeTab(tab)

/** Close a tab and offer Undo, Raycast-style, instead of asking first. */
export function closeTabWithUndo(tab: Tab) {
  const reopenable = isReopenable(tab)
  tabStore.closeTab(tab.id)
  if (!reopenable) return
  showToast(i18n.t('tab_closed'), {
    action: { label: i18n.t('undo'), onPress: () => tabStore.reopenClosedTab(0) }
  })
}

const TabsOverviewBase: React.FC<TabsOverviewProps> = ({ onDismiss, setAddressFocused, onNewTab, onNewPrivateTab }) => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const screen = Dimensions.get('window')
  const ITEM_W = screen.width * 0.42
  const ITEM_H = screen.height * 0.28
  // Deterministic row pitch lets getItemLayout report exact offsets without
  // measuring/rendering every row — FlatList knows the full content height up
  // front, so scrollToEnd lands at the true bottom while virtualization keeps
  // only the bottom window mounted (memory conscious).
  const ROW_GUTTER = spacing.sm
  const ROW_H = ITEM_H + ROW_GUTTER * 2
  const insets = useSafeAreaInsets()

  // Tabs are stored oldest-first → newest fills the bottom-right of the grid.
  // Open anchored at the bottom (newest in view); scroll up reaches older tabs.
  // Stop auto-anchoring once the user drags, so closing/relayout never yanks
  // their scroll position. Remounts per open (showTabsView toggle) reset this.
  const listRef = React.useRef<FlatList<Tab>>(null)
  const [openingId, setOpeningId] = React.useState<number | null>(null)
  const userScrolled = React.useRef(false)

  // Tab search: shown once there are enough tabs to need it.
  const [query, setQuery] = React.useState('')
  const showSearch = tabStore.tabs.length >= 6
  const q = query.trim().toLowerCase()
  const shownTabs = q
    ? tabStore.tabs.filter(tab => (tab.title || '').toLowerCase().includes(q) || tab.url.toLowerCase().includes(q))
    : tabStore.tabs.slice()

  const openTabMenu = (tab: Tab) => {
    const isBlank = isHomeTab(tab)
    showActionMenu({
      title: isBlank ? t('new_tab') : tab.title || tab.url,
      subtitle: isBlank ? undefined : tab.url,
      actions: [
        ...(isBlank
          ? []
          : [
              {
                key: 'pin',
                label: bookmarkStore.isPinned(tab.url) ? t('action_unpin') : t('action_pin'),
                icon: 'pin-outline' as const,
                onPress: () => {
                  const now = bookmarkStore.togglePin(tab.title || tab.url, tab.url)
                  pinToast(now, () => bookmarkStore.togglePin(tab.title || tab.url, tab.url))
                }
              },
              ...linkActions(tab.url)
            ]),
        {
          key: 'close',
          label: t('a11y_close_tab'),
          icon: 'close-circle-outline',
          destructive: true,
          onPress: () => closeTabWithUndo(tab)
        }
      ]
    })
  }

  const renderItem = ({ item, index }: { item: Tab; index: number }) => {
    const renderSwipeAction = (
      _progress: Animated.AnimatedInterpolation<number>,
      dragX: Animated.AnimatedInterpolation<number>,
      direction: 'left' | 'right'
    ) => {
      const opacity = dragX.interpolate({
        inputRange: direction === 'left' ? [0, 100] : [-100, 0],
        outputRange: direction === 'left' ? [0, 1] : [1, 0],
        extrapolate: 'clamp'
      })
      return (
        <Animated.View style={[styles.swipeDelete, { backgroundColor: colors.error, opacity }]}>
          <Ionicons name="trash-outline" size={22} color="#fff" />
        </Animated.View>
      )
    }

    const opening = openingId != null
    return (
      <Reanimated.View
        style={{
          transitionProperty: ['transform', 'opacity'],
          transitionDuration: 180,
          transform: [{ scale: openingId === item.id ? 1.18 : 1 }],
          opacity: opening && openingId !== item.id ? 0 : 1
        }}
        entering={
          reducedMotion
            ? undefined
            : FadeInDown.duration(durations.quick)
                .delay(Math.min(index * 20, 160))
                .springify()
                .stiffness(springs.settle.stiffness)
                .damping(springs.settle.damping)
        }
      >
        <Swipeable
          renderRightActions={(p, d) => renderSwipeAction(p, d, 'right')}
          renderLeftActions={(p, d) => renderSwipeAction(p, d, 'left')}
          friction={1}
          leftThreshold={10}
          rightThreshold={10}
          overshootLeft={false}
          overshootRight={false}
          onSwipeableWillOpen={() => {
            InteractionManager.runAfterInteractions(() => {
              setAddressFocused(false)
              Keyboard.dismiss()
              closeTabWithUndo(item)
            })
          }}
        >
          <Pressable
            style={[
              styles.tabPreview,
              {
                width: ITEM_W,
                height: ITEM_H,
                // selection is the one place the accent blue marks the browser's own chrome
                borderColor: item.id === tabStore.activeTabId ? colors.info : colors.separator,
                borderWidth: item.id === tabStore.activeTabId ? 2.5 : StyleSheet.hairlineWidth,
                backgroundColor: colors.backgroundSecondary
              }
            ]}
            onPress={() => {
              haptics.tap()
              if (reducedMotion) {
                tabStore.setActiveTab(item.id)
                onDismiss()
                return
              }
              // the tab grows towards the full page, then the grid closes onto it
              setOpeningId(item.id)
              setTimeout(() => {
                tabStore.setActiveTab(item.id)
                onDismiss()
              }, 180)
            }}
            onLongPress={() => openTabMenu(item)}
            // Swipe-to-close and the nested × are unreachable for screen-reader
            // and switch users, so expose closing as a custom action (WCAG 2.5.1).
            accessibilityRole="button"
            accessibilityLabel={t('a11y_tab_label', {
              title: isHomeTab(item) ? t('new_tab') : item.title || item.url || t('new_tab'),
              index: index + 1,
              count: tabStore.tabs.length
            })}
            accessibilityState={{ selected: item.id === tabStore.activeTabId }}
            accessibilityActions={[
              { name: 'close', label: t('a11y_close_tab') },
              { name: 'more', label: t('a11y_more_options') }
            ]}
            onAccessibilityAction={event => {
              if (event.nativeEvent.actionName === 'close') closeTabWithUndo(item)
              else if (event.nativeEvent.actionName === 'more') openTabMenu(item)
            }}
          >
            <TouchableOpacity
              style={[styles.closeButton, { backgroundColor: colors.fill }]}
              onPress={e => {
                e.stopPropagation()
                closeTabWithUndo(item)
              }}
              hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_close_tab')}
            >
              <Ionicons name="close" size={14} color={colors.textPrimary} />
            </TouchableOpacity>

            <View style={{ flex: 1, overflow: 'hidden' }}>
              {isHomeTab(item) ? (
                <HomeTabPreview isPrivate={item.isPrivate} />
              ) : item.thumbnailUri ? (
                <Image
                  source={{ uri: item.thumbnailUri }}
                  // The thumbnail file path is constant per tab ("<id>.jpg"), so a
                  // recaptured snapshot overwrites it under the same URI. expo-image
                  // caches by URI and would keep showing the first bitmap — disable
                  // caching and key the view on the version so each capture reloads.
                  cachePolicy="none"
                  recyclingKey={`${item.id}:${item.thumbnailVersion ?? 0}`}
                  style={{ flex: 1 }}
                  contentFit="cover"
                  transition={200}
                />
              ) : (
                <View style={styles.emptyTab}>
                  <Ionicons name="globe-outline" size={28} color={colors.textSecondary} />
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 4 }} numberOfLines={1}>
                    {item.title || item.url}
                  </Text>
                </View>
              )}
              <View style={[styles.titleBar, { backgroundColor: colors.chromeBackground }]}>
                {item.isPrivate ? (
                  <Ionicons
                    name="eye-off-outline"
                    size={12}
                    color={colors.textPrimary}
                    style={{ marginRight: 4 }}
                    accessibilityLabel={t('private_tab')}
                  />
                ) : null}
                <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 12 }}>
                  {isHomeTab(item) ? t('new_tab') : item.title || t('new_tab')}
                </Text>
              </View>
            </View>
          </Pressable>
        </Swipeable>
      </Reanimated.View>
    )
  }

  return (
    <Reanimated.View
      // opening the grid zooms out of the page a little, as Brave and Safari do
      style={[
        styles.container,
        { backgroundColor: colors.background + 'ee' },
        reducedMotion ? null : { animationName: gridIn, animationDuration: 220, animationTimingFunction: 'ease-out' }
      ]}
      accessibilityViewIsModal
      onAccessibilityEscape={onDismiss}
    >
      <TouchableWithoutFeedback onPress={onDismiss} accessibilityRole="button" accessibilityLabel={t('dismiss')}>
        <View style={StyleSheet.absoluteFill} />
      </TouchableWithoutFeedback>

      <FlatList
        ref={listRef}
        data={shownTabs}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          showSearch ? (
            <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
              <Ionicons name="search" size={15} color={colors.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t('search_tabs')}
                placeholderTextColor={colors.textSecondary}
                style={[styles.searchInput, { color: colors.textPrimary }]}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel={t('search_tabs')}
                clearButtonMode="while-editing"
              />
            </View>
          ) : null
        }
        ListEmptyComponent={
          q ? (
            <EmptyState
              compact
              art={<NoMatchArt />}
              title={t('find_in_page_no_matches')}
              body={t('tabs_no_match_body', { query: query.trim() })}
            />
          ) : null
        }
        renderItem={renderItem}
        keyExtractor={item => item.id.toString()}
        numColumns={2}
        removeClippedSubviews
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={50}
        initialNumToRender={6}
        windowSize={10}
        extraData={tabStore.activeTabId}
        getItemLayout={(_, index) => {
          const row = Math.floor(index / 2)
          return { length: ROW_H, offset: ROW_H * row, index }
        }}
        onScrollBeginDrag={() => {
          userScrolled.current = true
        }}
        onContentSizeChange={() => {
          if (!userScrolled.current) listRef.current?.scrollToEnd({ animated: false })
        }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'flex-end',
          padding: spacing.md,
          paddingTop: insets.top + spacing.md,
          paddingBottom: 100
        }}
      />

      <BlurChrome
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.md,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.separator
          }
        ]}
      >
        <TouchableOpacity
          style={styles.clearAllButton}
          onPress={() => {
            haptics.confirm()
            onDismiss()
            setAddressFocused(false)
            Keyboard.dismiss()
            // Recently closed keeps one entry per URL, so count distinct URLs
            const reopenable = new Set(tabStore.tabs.filter(isReopenable).map(tab => tab.url)).size
            tabStore.clearAllTabs()
            if (reopenable > 0) {
              showToast(t('all_tabs_closed'), {
                action: {
                  label: t('undo'),
                  // oldest first, so the tabs come back in their original order
                  onPress: () => {
                    for (let i = reopenable - 1; i >= 0; i--) tabStore.reopenClosedTab(i)
                  }
                }
              })
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_close_all_tabs')}
        >
          <Ionicons name="trash-outline" size={20} color={colors.accent} />
          <Text style={[styles.clearAllText, { color: colors.accent }]}>{t('clear_all_tabs')}</Text>
        </TouchableOpacity>
        {onNewPrivateTab && (
          <IconButton
            name="eye-off-outline"
            onPress={() => {
              haptics.confirm()
              onNewPrivateTab()
            }}
            size={22}
            color={colors.accent}
            accessibilityLabel={t('new_private_tab')}
          />
        )}
        {onNewTab && (
          <IconButton
            name="add"
            onPress={() => {
              haptics.confirm()
              onNewTab()
            }}
            size={24}
            color={colors.accent}
            accessibilityLabel={t('new_tab')}
          />
        )}
        <IconButton name="close" onPress={onDismiss} size={24} color={colors.accent} accessibilityLabel={t('done')} />
      </BlurChrome>
    </Reanimated.View>
  )
}

export const TabsOverview = observer(TabsOverviewBase)

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: '4%',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radii.md
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  noMatch: { textAlign: 'center', marginTop: spacing.xxl, fontSize: 15 },
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 100
  },
  tabPreview: {
    // marginVertical is numeric (spacing.sm) so it matches ROW_H exactly for
    // getItemLayout; horizontal stays percentage to center the 2-col grid.
    marginVertical: spacing.sm,
    marginHorizontal: '4%',
    borderRadius: radii.md,
    overflow: 'hidden'
  },
  closeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10
  },
  emptyTab: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  titleBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm
  },
  swipeDelete: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 60,
    marginVertical: 10,
    borderRadius: radii.md
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl
  },
  clearAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    alignSelf: 'center'
  },
  clearAllText: {
    fontSize: 15
  }
})
