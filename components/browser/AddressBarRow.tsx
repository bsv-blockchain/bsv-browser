import React from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GlassPill, useGlassColors, PILL_RADIUS } from '@/components/browser/GlassPill'

interface AddressBarRowProps {
  addressText: string
  addressFocused: boolean
  isLoading: boolean
  canGoBack: boolean
  canGoForward: boolean
  isNewTab: boolean
  isHttps: boolean
  isPrivate?: boolean
  historyPopoverOpen: boolean
  onChangeText: (text: string) => void
  onSubmit: () => void
  onFocus: () => void
  onBlur: () => void
  onBack: () => void
  onBackLongPress: () => void
  onForward: () => void
  onForwardLongPress: () => void
  onReloadOrStop: () => void
  onClearText: () => void
  onCancelNewTab?: () => void
  /** close the results (also when the keyboard was already hidden by dragging them) */
  onCancel?: () => void
  /** long-press while not editing: copy link, paste and go */
  onLongPress?: () => void
  inputRef: React.RefObject<TextInput | null>
}

import { isDefaultHomepage, kNEW_TAB_URL } from '@/shared/constants'

function domainFromUrl(url: string): string {
  try {
    // the native home page stands in for the default homepage: show the placeholder, like a new tab
    if (url === kNEW_TAB_URL || !url || isDefaultHomepage(url)) return ''
    const { hostname } = new URL(url)
    return hostname
  } catch {
    return url
  }
}

const AddressBarRowImpl: React.FC<AddressBarRowProps> = ({
  addressText,
  addressFocused,
  isLoading,
  canGoBack,
  canGoForward,
  isNewTab,
  isHttps,
  isPrivate = false,
  historyPopoverOpen,
  onChangeText,
  onSubmit,
  onFocus,
  onBlur,
  onBack,
  onBackLongPress,
  onForward,
  onForwardLongPress,
  onReloadOrStop,
  onClearText,
  onCancelNewTab,
  onCancel,
  onLongPress,
  inputRef
}) => {
  const { t } = useTranslation()
  const gc = useGlassColors()

  const displayText = addressFocused ? addressText : domainFromUrl(addressText)
  // the native home page covers the default homepage: no lock or reload for it
  const onHome = isDefaultHomepage(addressText)

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        {/* Back / Forward live in the Brave-style toolbar under the bar now
            (BrowserToolbar); the row is the address field alone. */}
        {/* URL pill.
            GLASS CONSTRAINT: no Reanimated entering/exiting (or any fractional
            alpha animation) on ANYTHING inside this GlassPill. UIVisualEffectView
            snaps to transparent and sticks when alpha < 1 animations run in its
            subtree (see glassRevision comment in app/index.tsx). The focus
            crossfade from the polish spec was reverted for this reason —
            instant swap is the glass-safe behavior. */}
        <GlassPill flex={1} style={styles.urlPill}>
          {isPrivate && (
            <Ionicons
              name="eye-off-outline"
              size={13}
              color={gc.primary}
              style={styles.lockIcon}
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('private_tab')}
            />
          )}
          {!addressFocused && isHttps && !isNewTab && !onHome && !isPrivate && (
            <Ionicons
              name="lock-closed"
              size={12}
              color={gc.secondary}
              style={styles.lockIcon}
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('a11y_secure_connection')}
            />
          )}
          <TextInput
            ref={inputRef}
            editable
            value={displayText === 'new-tab-page' ? '' : displayText}
            onChangeText={onChangeText}
            onFocus={onFocus}
            onBlur={onBlur}
            onSubmitEditing={onSubmit}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={Platform.select({ ios: 'web-search', default: 'url' })}
            returnKeyType="go"
            accessibilityLabel={t('a11y_address_bar')}
            style={[
              styles.urlInput,
              {
                color: gc.primary,
                textAlign: addressFocused ? 'left' : 'center'
              }
            ]}
            placeholder={t('search_or_enter_website')}
            placeholderTextColor={gc.secondary}
            selectTextOnFocus
          />
          {/* while browsing, a tap still starts editing, and a long-press opens the
              bar's menu (a TextInput can't tell the two apart on its own) */}
          {!addressFocused && onLongPress ? (
            <Pressable
              style={styles.pressCatcher}
              onPress={() => {
                // focus() alone skips selectTextOnFocus: select the whole address
                // once the field has swapped the domain for it, so typing replaces it
                inputRef.current?.focus()
                setTimeout(() => inputRef.current?.setSelection(0, addressText.length), 60)
              }}
              onLongPress={onLongPress}
              delayLongPress={400}
              accessible={false}
              importantForAccessibility="no"
            />
          ) : null}
          {addressFocused ? (
            <TouchableOpacity
              onPress={onClearText}
              style={styles.inputAction}
              hitSlop={INPUT_ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_clear_text')}
            >
              <Ionicons name="close-circle" size={18} color={gc.secondary} />
            </TouchableOpacity>
          ) : isLoading ? (
            <TouchableOpacity
              onPress={onReloadOrStop}
              style={styles.inputAction}
              hitSlop={INPUT_ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_stop_loading')}
            >
              <Ionicons name="close" size={18} color={gc.secondary} />
            </TouchableOpacity>
          ) : !isNewTab && !onHome ? (
            <TouchableOpacity
              onPress={onReloadOrStop}
              style={styles.inputAction}
              hitSlop={INPUT_ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_reload')}
            >
              <Ionicons name="refresh" size={16} color={gc.secondary} />
            </TouchableOpacity>
          ) : null}
        </GlassPill>

        {/* Rightmost slot.
            - When editing: an in-bar close pill (cancel new tab / blur input).
            - Otherwise: a transparent 44px placeholder so the URL pill leaves
              space for the always-present kebab (rendered by the parent as a
              sibling overlay — it lives OUTSIDE the collapsing bar wrapper so
              it stays visible during the right-swipe collapse). */}
        {addressFocused ? (
          <GlassPill style={styles.morePill}>
            <TouchableOpacity
              onPress={() => {
                if (onCancelNewTab) {
                  onCancelNewTab()
                } else if (onCancel) {
                  onCancel()
                } else {
                  inputRef.current?.blur()
                  Keyboard.dismiss()
                }
              }}
              style={styles.moreButton}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={t('cancel')}
            >
              <Ionicons name="close" size={20} color={gc.accent} />
            </TouchableOpacity>
          </GlassPill>
        ) : null}
      </View>
    </View>
  )
}

// The in-field actions are drawn at 28pt to fit the pill; the slop brings the
// touch target to 44pt (WCAG 2.5.8 / Apple HIG) without changing the layout.
const INPUT_ACTION_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 }

const styles = StyleSheet.create({
  container: {
    // No background — fully transparent, pills float over content
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  pill: {
    overflow: 'hidden',
    minHeight: 44,
    borderRadius: PILL_RADIUS
  },
  navPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 44
  },
  navPillDual: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 88
  },
  navButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  navDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    opacity: 0.6
  },
  navPlaceholder: {
    width: 44
  },
  navPlaceholderDual: {
    width: 88
  },
  urlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs
  },
  lockIcon: {
    marginRight: spacing.xs
  },
  urlInput: {
    flex: 1,
    fontSize: typography.subhead.fontSize,
    fontWeight: typography.subhead.fontWeight,
    // No explicit lineHeight — lets iOS scale it correctly with Dynamic Type
    paddingVertical: 0
  },
  // over the text, clear of the reload / stop button at the end
  pressCatcher: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    right: 48
  },
  inputAction: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  morePill: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  moreButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  morePlaceholder: {
    width: 44
  },
  cancelButton: {
    paddingHorizontal: spacing.md,
    height: 44,
    justifyContent: 'center'
  },
  cancelText: {
    ...typography.body
  }
})

/**
 * Memoized: with stable (useCallback'd) handler props from the Browser, the
 * address bar — including its expensive LiquidGlass pill — skips reconciliation
 * on Browser re-renders that don't change its own inputs (chrome animation
 * state, unrelated context churn). It still updates on addressText / focus /
 * isLoading / canGoBack changes, which are its real inputs.
 */
export const AddressBarRow = React.memo(AddressBarRowImpl)
