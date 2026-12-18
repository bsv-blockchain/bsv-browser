/**
 * One collectible, full screen: desktop's CollectibleSheet adapted for a phone.
 *
 * A top bar stays put: Close, the name and "3 of 919", Previous and Next. Below, one page per
 * item, swiped sideways through the list it was opened from (the filtered, sorted one): the
 * picture, the name and number, Send and Burn; the details (collection, number, location with
 * copy); its traits; its history in this wallet; and View on chain. The page scrolls.
 *
 * It is opened by `?item=<txid.vout>` on the Collectibles tab or a collection, so it can be
 * linked to. Send and Burn open over it, inside the same modal.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  FlatList,
  I18nManager,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated'
import * as Clipboard from 'expo-clipboard'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { NETWORKS, type AppChain } from '@bsv/expo-wallet-toolbox/core/networks'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import {
  browse,
  displayName,
  shortLocation,
  traitLabel,
  type Collectible
} from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import { frequency, rarestFirst, stats } from '@bsv/expo-wallet-toolbox/core/collectibles/sigil'
import { CollectibleImage } from './CollectibleImage'
import { monoFont, nameAlign } from './CollectiblesParts'

export interface ViewerToast {
  id: number
  text: string
  type: 'success' | 'info' | 'error'
}

/** When this wallet got the item's transaction (the local wallet database), if it can tell. */
type ReceivedAt = (txid: string) => Promise<number | undefined>

export function CollectibleViewer({
  list,
  outpoint,
  chain,
  receivedAt,
  onBrowse,
  onClose,
  onSend,
  onBurn,
  onOpenCollection,
  toast,
  onToast,
  children
}: {
  /** the list it browses (already filtered and sorted) */
  list: Collectible[]
  outpoint: string | null
  chain: AppChain
  receivedAt: ReceivedAt
  onBrowse: (outpoint: string) => void
  onClose: () => void
  onSend: (item: Collectible) => void
  onBurn: (item: Collectible) => void
  /** the collection link above the name; leave out when already in that collection */
  onOpenCollection?: (item: Collectible) => void
  /** a short message over the pages (the app's toasts sit under this modal) */
  toast: ViewerToast | null
  onToast: (toast: Omit<ViewerToast, 'id'>) => void
  /** the Send and Burn sheets, drawn over the pages */
  children?: React.ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const { item, previous, next, position, index } = browse(list, outpoint)
  const open = !!item
  const pager = useRef<FlatList<Collectible>>(null)
  const shown = useRef(index)
  const rtl = I18nManager.isRTL

  // Browsing from outside (the buttons, a link): page to it.
  useEffect(() => {
    if (!open || index < 0 || index === shown.current) return
    shown.current = index
    pager.current?.scrollToIndex({ index, animated: true })
  }, [open, index])

  const onSettle = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const page = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width))
      const at = list[page]
      if (!at || page === shown.current) return
      shown.current = page
      onBrowse(at.outpoint)
    },
    [list, width, onBrowse]
  )

  const title = item ? displayName(item) : ''
  const positionText = t('collect_position', {
    n: position.toLocaleString(i18n.language),
    total: list.length.toLocaleString(i18n.language)
  })

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.flex}>
        <View style={[styles.flex, { backgroundColor: colors.canvasBase }]}>
          <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
          <SafeAreaView style={styles.flex} edges={['top', 'left', 'right']}>
            {item ? (
              <>
                <View style={[styles.bar, { borderBottomColor: colors.separator }]}>
                  <BarButton icon="close" label={t('collect_close')} onPress={onClose} />
                  <View
                    style={styles.barTitle}
                    accessible
                    accessibilityRole="header"
                    accessibilityLabel={t('collect_position_named', { name: title, n: position, total: list.length })}
                  >
                    <Text style={[styles.barName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {title}
                    </Text>
                    <Text style={[styles.barPosition, { color: colors.textSecondary }]}>{positionText}</Text>
                  </View>
                  <BarButton
                    icon={rtl ? 'chevron-forward' : 'chevron-back'}
                    label={t('collect_previous')}
                    disabled={!previous}
                    onPress={() => previous && onBrowse(previous.outpoint)}
                  />
                  <BarButton
                    icon={rtl ? 'chevron-back' : 'chevron-forward'}
                    label={t('collect_next')}
                    disabled={!next}
                    onPress={() => next && onBrowse(next.outpoint)}
                  />
                </View>
                <FlatList
                  ref={pager}
                  data={list}
                  keyExtractor={row => row.outpoint}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  initialScrollIndex={Math.max(0, index)}
                  getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                  onMomentumScrollEnd={onSettle}
                  windowSize={3}
                  initialNumToRender={1}
                  maxToRenderPerBatch={2}
                  onScrollToIndexFailed={() => {}}
                  renderItem={({ item: row }) => (
                    <View style={{ width }}>
                      <ItemPage
                        item={row}
                        chain={chain}
                        receivedAt={receivedAt}
                        onSend={onSend}
                        onBurn={onBurn}
                        onOpenCollection={onOpenCollection}
                        onToast={onToast}
                      />
                    </View>
                  )}
                />
              </>
            ) : null}
          </SafeAreaView>
          {children}
          <ToastCapsule toast={toast} />
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

function BarButton({
  icon,
  label,
  onPress,
  disabled
}: {
  icon: React.ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={styles.barButton}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Ionicons name={icon} size={24} color={disabled ? colors.textQuaternary : colors.textPrimary} />
    </TouchableOpacity>
  )
}

function ItemPage({
  item,
  chain,
  receivedAt,
  onSend,
  onBurn,
  onOpenCollection,
  onToast
}: {
  item: Collectible
  chain: AppChain
  receivedAt: ReceivedAt
  onSend: (item: Collectible) => void
  onBurn: (item: Collectible) => void
  onOpenCollection?: (item: Collectible) => void
  onToast: (toast: Omit<ViewerToast, 'id'>) => void
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { width, height } = useWindowDimensions()
  const title = displayName(item)
  const explorer = NETWORKS[chain]?.woc?.explorerBase
  const [received, setReceived] = useState<number | undefined>()
  useEffect(() => {
    let alive = true
    receivedAt(item.txid).then(
      value => alive && setReceived(value),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [item.txid, receivedAt])

  // The picture no taller than half the screen, so the name and Send stay in view.
  const pictureSize = Math.min(width - spacing.lg * 2, height * 0.45)
  const location = `${item.txid}:${item.vout}`

  const attributes = item.twetch && rarestFirst(item.twetch)
  const summary = item.twetch && stats(item.twetch, i18n.language)
  const market = item.sigil?.contractId && `https://twetch.com/market/${item.sigil?.contractId}?token=${item.number}`
  const copy = async (value = location) => {
    try {
      await Clipboard.setStringAsync(value)
      onToast({ text: t('collect_copied'), type: 'success' })
    } catch {
      onToast({ text: t('collect_copy_failed'), type: 'error' })
    }
  }
  const viewOnChain = () => {
    if (!explorer) return
    Linking.openURL(`${explorer}/tx/${item.txid}`).catch(() => onToast({ text: t('explorer_open_failed'), type: 'error' }))
  }

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={[styles.picture, { width: pictureSize }]}>
        <CollectibleImage item={item} chain={chain} radius={radii.xl - 8} alt={title} />
      </View>

      <View>
        {onOpenCollection ? (
          <TouchableOpacity onPress={() => onOpenCollection(item)} accessibilityRole="link" hitSlop={8} style={styles.collectionLink}>
            <Text style={[styles.collection, nameAlign, { color: colors.textSecondary }]} numberOfLines={1}>
              {item.collectionName}
            </Text>
          </TouchableOpacity>
        ) : (
          <Text style={[styles.collection, nameAlign, { color: colors.textSecondary }]} numberOfLines={1}>
            {item.collectionName}
          </Text>
        )}
        <View style={styles.titleRow}>
          <Text style={[styles.title, nameAlign, { color: colors.textPrimary }]} accessibilityRole="header">
            {title}
          </Text>
          {item.number !== undefined && (
            <Text style={[styles.number, { color: colors.textSecondary }]}>#{item.number.toLocaleString(i18n.language)}</Text>
          )}
        </View>
      </View>

      {item.unlock ? (
        <View style={styles.actions}>
          <Button label={t('collect_send')} icon="paper-plane-outline" onPress={() => onSend(item)} style={styles.flex} />
          <Button label={t('collect_burn')} icon="flame-outline" variant="destructive" onPress={() => onBurn(item)} style={styles.flex} />
        </View>
      ) : (
        <View style={[styles.info, { backgroundColor: colors.fillTertiary }]}>
          <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} />
          <Text style={[styles.infoText, { color: colors.textPrimary }]}>{t('collect_cant_move')}</Text>
        </View>
      )}

      <Section title={t('collect_details')}>
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
          <DetailRow term={t('collect_collection')}>
            <Text style={[styles.dd, { color: colors.textPrimary }]}>{item.collectionName}</Text>
          </DetailRow>
          {item.number !== undefined && (
            <DetailRow term={t('collect_number')}>
              <Text style={[styles.dd, { color: colors.textPrimary }]}>#{item.number.toLocaleString(i18n.language)}</Text>
            </DetailRow>
          )}
          {item.sigil && (
            <DetailRow term="Sigil">
              <Text selectable style={[styles.mono, { color: colors.textPrimary }]}>
                {item.sigil.contractId ?? item.sigil.contractHash}
              </Text>
            </DetailRow>
          )}
          {market && (
            <DetailRow term={t('collect_twetch_link')}>
              <View style={styles.locationRow}>
                <TouchableOpacity onPress={() => void Linking.openURL(market).catch(() => onToast({ text: t('explorer_open_failed'), type: 'error' }))} accessibilityRole="link">
                  <Text style={[styles.dd, { color: colors.textPrimary }]}>Twetch #{item.number}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => void copy(market)} style={styles.copy} accessibilityRole="button" accessibilityLabel={t('collect_twetch_link')}>
                  <Ionicons name="copy-outline" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </DetailRow>
          )}
          <DetailRow term={t('collect_location')} last>
            <View style={styles.locationRow}>
              <Text style={[styles.mono, { color: colors.textPrimary }]} numberOfLines={1} accessibilityLabel={location}>
                {shortLocation(item)}
              </Text>
              <TouchableOpacity
                onPress={() => void copy()}
                style={styles.copy}
                accessibilityRole="button"
                accessibilityLabel={t('collect_copy_location')}
              >
                <Ionicons name="copy-outline" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </DetailRow>
        </View>
      </Section>

      {!!summary?.length && (
        <Section title={t('collect_statistics')}>
          <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
            {summary.map(([key, value], index) => (
              <DetailRow key={key} term={t(key)} last={index === summary.length - 1}>
                <Text style={[styles.traitValue, { color: colors.textPrimary }]}>{value}</Text>
              </DetailRow>
            ))}
          </View>
        </Section>
      )}

      {item.traits.length > 0 && (
        <Section title={t('collect_traits')}>
          <View style={styles.traits}>
            {item.traits.map(([key, value], index) => (
              <View key={index} style={[styles.trait, { backgroundColor: colors.surfaceRaised }]}>
                <Text style={[styles.traitKey, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.twetch ? traitLabel(key) : key}
                </Text>
                <Text style={[styles.traitValue, { color: colors.textPrimary }]}>{value}</Text>
                {attributes && (
                  <View style={styles.frequency}>
                    {!!attributes[index].rarity && (
                      <Text style={[styles.badge, { color: colors.textPrimary, backgroundColor: colors.fillTertiary }]}>
                        {attributes[index].rarity}
                      </Text>
                    )}
                    {!!attributes[index].count && (
                      <Text style={[styles.traitKey, { color: colors.textSecondary }]}>
                        {[attributes[index].count?.toLocaleString(i18n.language), frequency(attributes[index].count, item.twetch?.series, i18n.language)].filter(Boolean).join(' · ')}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            ))}
          </View>
        </Section>
      )}

      <Section title={t('collect_history')}>
        <View style={[styles.card, styles.historyRow, { backgroundColor: colors.surfaceRaised }]}>
          <Text style={[styles.dd, styles.flex, { color: colors.textPrimary }]}>{t('collect_history_received')}</Text>
          {received ? (
            <Text style={[styles.dd, { color: colors.textSecondary }]}>
              {new Date(received).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
            </Text>
          ) : null}
        </View>
      </Section>

      {explorer ? (
        <Button
          label={t('collect_view_on_chain')}
          icon="open-outline"
          variant="secondary"
          onPress={viewOnChain}
          accessibilityHint={t('collect_opens_browser')}
          style={styles.chainButton}
        />
      ) : null}
    </ScrollView>
  )
}

/** The toast, drawn inside the modal; it leaves after a moment. Announced for screen readers. */
function ToastCapsule({ toast }: { toast: ViewerToast | null }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [hiddenId, setHiddenId] = useState(0)
  useEffect(() => {
    if (!toast) return
    AccessibilityInfo.announceForAccessibility(toast.text)
    const timer = setTimeout(() => setHiddenId(toast.id), 2600)
    return () => clearTimeout(timer)
  }, [toast])
  const shown = toast && toast.id !== hiddenId ? toast : null
  if (!shown) return null
  const icon = shown.type === 'success' ? 'checkmark-circle' : shown.type === 'error' ? 'alert-circle' : 'information-circle'
  const tint = shown.type === 'success' ? colors.success : shown.type === 'error' ? colors.error : colors.textSecondary
  return (
    <View pointerEvents="none" style={[styles.toastWrap, { top: insets.top + spacing.xxxl * 2 }]}>
      <Animated.View
        key={shown.id}
        entering={FadeInUp.duration(180)}
        exiting={FadeOut.duration(160)}
        style={[styles.toast, { backgroundColor: colors.sheetBase, borderColor: colors.separator }]}
      >
        <Ionicons name={icon} size={18} color={tint} />
        <Text style={[styles.toastText, { color: colors.textPrimary }]}>{shown.text}</Text>
      </Animated.View>
    </View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  )
}

function DetailRow({ term, children, last }: { term: string; children: React.ReactNode; last?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.detailRow, !last && { borderBottomColor: colors.hairline, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Text style={[styles.dt, { color: colors.textSecondary }]}>{term}</Text>
      <View style={styles.flex}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  barButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: spacing.xs },
  barName: { ...typography.headline },
  barPosition: { ...typography.caption1, fontVariant: ['tabular-nums'] },
  page: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.xl },
  picture: { alignSelf: 'center' },
  collectionLink: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' },
  collection: { ...typography.subhead, fontWeight: '500' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md, marginTop: 2 },
  title: { ...typography.title2, flexShrink: 1 },
  number: { ...typography.title3, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: spacing.md },
  info: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg },
  infoText: { ...typography.footnote, flex: 1 },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.sectionHeader },
  card: { borderRadius: radii.lg, paddingHorizontal: spacing.lg },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 48, paddingVertical: spacing.sm },
  dt: { ...typography.subhead, width: 96 },
  dd: { ...typography.subhead, fontWeight: '500' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  mono: { ...typography.footnote, fontFamily: monoFont, flexShrink: 1 },
  copy: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginVertical: -spacing.sm },
  traits: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  trait: { flexGrow: 1, flexBasis: '45%', padding: spacing.md, borderRadius: radii.md },
  frequency: { marginTop: 'auto', paddingTop: spacing.sm, gap: spacing.xs, alignItems: 'flex-start' },
  badge: { ...typography.caption1, fontWeight: '600', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.sm, overflow: 'hidden' },
  traitKey: { ...typography.caption1 },
  traitValue: { ...typography.subhead, fontWeight: '600' },
  historyRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: spacing.md },
  chainButton: { alignSelf: 'flex-start' },
  toastWrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center', zIndex: 100 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 420
  },
  toastText: { ...typography.subhead, fontWeight: '500', flexShrink: 1 }
})
