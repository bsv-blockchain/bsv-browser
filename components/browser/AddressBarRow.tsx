import React from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'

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
  /** the icon before the site name: open the site's connection info, anchored to it */
  onSiteInfo?: (anchor: { x: number; y: number; width: number; height: number }) => void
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
  onSiteInfo,
  inputRef
}) => {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const gc = { primary: colors.textPrimary, secondary: colors.textSecondary, accent: colors.textPrimary }
  const siteIconRef = React.useRef<View>(null)
  // the latest text, so a late select-all can tell whether typing already began
  const textRef = React.useRef(addressText)
  textRef.current = addressText
  // a keystroke since the bar was tapped: the select-all must not swallow it
  const typedSinceTap = React.useRef(false)

  const displayText = addressFocused ? addressText : domainFromUrl(addressText)
  // the native home page covers the default homepage: no lock or reload for it
  const onHome = isDefaultHomepage(addressText)
  // a page is showing (not the start page, not editing): its connection icon leads the field
  const onPage = !addressFocused && !isNewTab && !onHome && !!displayText
  const siteIcon: React.ComponentProps<typeof Ionicons>['name'] = isPrivate
    ? 'eye-off-outline'
    : isHttps
      ? 'lock-closed'
      : 'information-circle'

  return (
    // One solid band across the screen (Brave-style), the field a filled rounded box inside it
    <View style={[styles.container, { backgroundColor: colors.chromeSolid }]}>
      <View style={styles.row}>
        <View style={[styles.field, { backgroundColor: colors.chromeField }]}>
          {onPage ? (
            <TouchableOpacity
              ref={siteIconRef}
              onPress={() =>
                siteIconRef.current?.measureInWindow((x, y, width, height) => onSiteInfo?.({ x, y, width, height }))
              }
              disabled={!onSiteInfo}
              style={styles.siteIcon}
              hitSlop={INPUT_ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={
                isPrivate ? t('private_tab') : isHttps ? t('a11y_secure_connection') : t('site_info_insecure_title')
              }
              accessibilityHint={t('a11y_site_info')}
            >
              <Ionicons name={siteIcon} size={isHttps && !isPrivate ? 14 : 18} color={gc.secondary} />
            </TouchableOpacity>
          ) : isPrivate ? (
            <View style={styles.siteIcon}>
              <Ionicons name="eye-off-outline" size={16} color={gc.secondary} />
            </View>
          ) : null}
          <TextInput
            ref={inputRef}
            testID="address-bar-input"
            editable
            value={displayText === 'new-tab-page' ? '' : displayText}
            onChangeText={text => {
              typedSinceTap.current = true
              onChangeText(text)
            }}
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
                typedSinceTap.current = false
                inputRef.current?.focus()
                const select = () => {
                  // on a busy phone the first keystroke can land first: selecting it
                  // then would let the next key replace it. (Compare keystrokes, not text:
                  // focusing swaps the domain shown for the full address.)
                  if (!typedSinceTap.current) inputRef.current?.setSelection(0, textRef.current.length)
                }
                setTimeout(select, 60)
                // once more after the full address has rendered in place of the domain
                setTimeout(select, 180)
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
              testID="address-bar-reload"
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
              testID="address-bar-reload"
              accessibilityRole="button"
              accessibilityLabel={t('a11y_reload')}
            >
              <Ionicons name="refresh" size={16} color={gc.secondary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Rightmost slot.
            - When editing: an in-bar close pill (cancel new tab / blur input).
            - Otherwise: a transparent 44px placeholder so the URL pill leaves
              space for the always-present kebab (rendered by the parent as a
              sibling overlay — it lives OUTSIDE the collapsing bar wrapper so
              it stays visible during the right-swipe collapse). */}
        {addressFocused ? (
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
            style={styles.cancelButton}
            activeOpacity={0.6}
            accessibilityRole="button"
          >
            <Text style={[styles.cancelText, { color: gc.primary }]}>{t('cancel')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  )
}

// The in-field actions are drawn at 28pt to fit the pill; the slop brings the
// touch target to 44pt (WCAG 2.5.8 / Apple HIG) without changing the layout.
const INPUT_ACTION_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 }

const styles = StyleSheet.create({
  // full width and opaque; ADDRESS_BAR_HEIGHT = 6 + 44 + 4
  container: {
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    paddingBottom: 4
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm
  },
  siteIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  urlInput: {
    flex: 1,
    fontSize: typography.body.fontSize,
    // No explicit lineHeight — lets iOS scale it correctly with Dynamic Type
    paddingVertical: 0,
    paddingHorizontal: spacing.xs
  },
  // over the text, clear of the site icon at the start and reload / stop at the end
  pressCatcher: {
    position: 'absolute',
    left: 40,
    top: 0,
    bottom: 0,
    right: 40
  },
  inputAction: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelButton: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs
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
