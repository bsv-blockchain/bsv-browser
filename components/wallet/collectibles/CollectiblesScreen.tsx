/**
 * Collectibles: the 1Sat Ordinals and Sigils this wallet holds, in every basket, grouped into collections.
 * Desktop's Collectibles page, for a phone.
 *
 *   /collectibles                        all collections, as cards (cover, name, how many), pushed from Activity
 *   /collectibles/<collection>           one collection: its items (picture, name, number)
 *   …?item=<txid.vout>                   one item, full screen (so it can be linked to)
 *
 * Both lists search and sort; the item viewer browses the list as filtered and sorted. Names come
 * from the chain only; no prices. Send and Burn are real transactions, each reviewed first
 * (CollectibleActions.tsx). Opening the tab or pulling to refresh also takes in collectibles other
 * wallets sent to this one (the `collectibles_inbox` message box).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import {
  COLLECTION_SORTS,
  ITEM_SORTS,
  groupCollections,
  matchesCollection,
  matchesItem,
  sortCollections,
  sortItems,
  type Collectible,
  type Collection,
  type CollectionSort,
  type ItemSort
} from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import { EmptyState } from '@/components/art/EmptyState'
import { CollectiblesArt } from '@/components/art/CollectiblesArt'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { ErrorArt } from '@/components/art/ErrorArt'
import WalletLockNotice from '@bsv/expo-wallet-toolbox/ui/components/security/WalletLockNotice'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { useCollectibles } from './useCollectibles'
import {
  CollectionCard,
  GRID_GAP,
  GRID_PADDING,
  GridSkeleton,
  ItemCard,
  Notice,
  SearchField,
  SortChip,
  Stats
} from './CollectiblesParts'
import { CollectibleViewer, type ViewerToast } from './CollectibleViewer'
import { BurnCollectibleSheet, ReceiveSigilSheet, SendCollectibleSheet } from './CollectibleActions'

/** A collection's own screen (app/collectibles/[collection].tsx). */
const collectionHref = (id: string) => `/collectibles/${encodeURIComponent(id)}` as Href

const SORT_KEYS = { collections: 'collectibles.sort.v1', items: 'collectibles.itemSort.v1' }
/** The sorts chosen this session (and saved for the next). */
const chosen: { collections: CollectionSort; items: ItemSort; read: boolean } = { collections: 'name', items: 'number', read: false }

function useSorts() {
  const [collectionSort, setCollectionSort] = useState<CollectionSort>(chosen.collections)
  const [itemSort, setItemSort] = useState<ItemSort>(chosen.items)
  useEffect(() => {
    if (chosen.read) return
    chosen.read = true
    void AsyncStorage.multiGet([SORT_KEYS.collections, SORT_KEYS.items]).then(
      ([[, c], [, i]]) => {
        if (c && (COLLECTION_SORTS as string[]).includes(c)) setCollectionSort((chosen.collections = c as CollectionSort))
        if (i && (ITEM_SORTS as string[]).includes(i)) setItemSort((chosen.items = i as ItemSort))
      },
      () => {}
    )
  }, [])
  const pickCollectionSort = (value: CollectionSort) => {
    chosen.collections = value
    setCollectionSort(value)
    void AsyncStorage.setItem(SORT_KEYS.collections, value).catch(() => {})
  }
  const pickItemSort = (value: ItemSort) => {
    chosen.items = value
    setItemSort(value)
    void AsyncStorage.setItem(SORT_KEYS.items, value).catch(() => {})
  }
  return { collectionSort, itemSort, pickCollectionSort, pickItemSort }
}

export function CollectiblesScreen({ collectionId }: { collectionId?: string }) {
  const { t, i18n } = useTranslation()
  const { unlockState } = useLocalStorage()
  const { scrolled, onScroll, scrollEventThrottle } = useHeaderScroll()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const locale = i18n.language
  const data = useCollectibles()
  const chain = data.chain
  const [receiving, setReceiving] = useState(false)
  const params = useLocalSearchParams<{ item?: string }>()
  const itemParam = typeof params.item === 'string' && params.item ? params.item : null

  // Each time it comes into view: read again if stale, and pick up what other wallets sent.
  const { onOpen } = data
  useFocusEffect(
    useCallback(() => {
      onOpen()
    }, [onOpen])
  )

  const collections = useMemo(() => groupCollections(data.items, locale), [data.items, locale])
  const collection = collectionId ? collections.find(row => row.id === collectionId) : undefined

  // Each collection is its own screen, so a new place starts with an empty search.
  const [search, setSearch] = useState('')
  const { collectionSort, itemSort, pickCollectionSort, pickItemSort } = useSorts()

  const shownCollections = useMemo(
    () => sortCollections(collections.filter(row => matchesCollection(row, search)), collectionSort, locale),
    [collections, search, collectionSort, locale]
  )
  const shownItems = useMemo(
    () => (collection ? sortItems(collection.items.filter(item => matchesItem(item, search)), itemSort, locale) : []),
    [collection, search, itemSort, locale]
  )

  // ?item=<outpoint>: the open viewer. It browses what the page shows, or the item's whole
  // collection when a search hides it (or it was linked to from the tab).
  const browseList = useMemo(() => {
    if (!itemParam) return shownItems
    if (shownItems.some(item => item.outpoint === itemParam)) return shownItems
    const owner = collections.find(row => row.items.some(item => item.outpoint === itemParam))
    return owner ? sortItems(owner.items, itemSort, locale) : []
  }, [itemParam, shownItems, collections, itemSort, locale])
  const setItemParam = useCallback((outpoint: string | null) => {
    router.setParams({ item: outpoint ?? undefined })
  }, [])

  const [sending, setSending] = useState<Collectible | null>(null)
  const [burning, setBurning] = useState<Collectible | null>(null)
  const [viewerToast, setViewerToast] = useState<ViewerToast | null>(null)
  const toastId = useRef(0)
  const onToast = useCallback((toast: Omit<ViewerToast, 'id'>) => setViewerToast({ ...toast, id: ++toastId.current }), [])

  /** After a send or burn: the item has gone, so the viewer moves on to its neighbour (or closes). */
  const afterMove = (item: Collectible, message: { text: string; type: 'success' | 'info' }) => {
    const index = browseList.findIndex(row => row.outpoint === item.outpoint)
    const neighbour = browseList[index + 1] ?? browseList[index - 1]
    setSending(null)
    setBurning(null)
    if (neighbour && neighbour.outpoint !== item.outpoint) {
      setItemParam(neighbour.outpoint)
      onToast(message)
    } else {
      setItemParam(null)
      // The app's toasts show once the viewer has gone.
      setTimeout(() => showToast(message.text, { type: message.type }), 400)
    }
    void data.reload()
  }

  // When this wallet got an item: its transaction's row in the local wallet database.
  const { storage } = data
  const times = useRef(new Map<string, Promise<number | undefined>>())
  const receivedAt = useCallback(
    (txid: string) => {
      let time = times.current.get(txid)
      if (!time) {
        time = (async () => {
          if (!storage) return undefined
          const rows = await storage.findTransactions({ partial: { txid }, noRawTx: true })
          const created = rows?.[0]?.created_at
          const ms = created ? new Date(created as unknown as string).getTime() : NaN
          return Number.isFinite(ms) ? ms : undefined
        })().catch(() => undefined)
        times.current.set(txid, time)
      }
      return time
    },
    [storage]
  )

  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = async () => {
    setRefreshing(true)
    try {
      await data.refresh()
    } finally {
      setRefreshing(false)
    }
  }

  const cardWidth = Math.floor((width - GRID_PADDING * 2 - GRID_GAP) / 2)
  const firstLoad = !data.loaded && (data.loading || !data.error || !data.ready)
  const walletLocked = ['lost', 'cancelled', 'unavailable'].includes(unlockState.status)
  const count = collection ? shownItems.length : shownCollections.length
  const showToolbar = data.items.length > 0 && (!collectionId || !!collection)

  const notices = (
    <>
      {data.received > 0 && (
        <Notice tone="success" text={t('collect_received', { count: data.received })} onClose={data.clearReceived} />
      )}
      {data.pending.length > 0 && (
        <Notice
          tone="warning"
          text={t('collect_pending', { count: data.pending.length })}
          action={{ label: t('collect_try_again'), onPress: () => void data.retryPending() }}
        />
      )}
      {data.loaded && data.failed.length > 0 && (
        <Notice
          text={t('collect_partial', { count: data.failed.length })}
          action={{ label: t('collect_try_again'), onPress: () => void data.reload(), disabled: data.loading }}
        />
      )}
      {data.loaded && !!data.error && (
        <Notice
          text={t('collect_refresh_failed')}
          action={{ label: t('collect_try_again'), onPress: () => void data.reload(), disabled: data.loading }}
        />
      )}
    </>
  )

  const header = (
    <View style={styles.headerBlock}>
      {collectionId && collection ? (
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {t('collect_items_count', { count: collection.items.length, n: collection.items.length.toLocaleString(locale) })}
        </Text>
      ) : null}
      {notices}
      {!collectionId && data.ready && chain !== 'scaletest' && (
        <Button variant="secondary" icon="download-outline" label={t('collect_sigil_receive')} onPress={() => setReceiving(true)} />
      )}
      {showToolbar && !collection && data.loaded && (
        <Stats collections={collections.length} items={data.items.length} locale={locale} />
      )}
      {showToolbar && (
        <View style={styles.toolbar}>
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={collection ? t('collect_search_items') : t('collect_search_collections')}
          />
          {collection ? (
            <SortChip value={itemSort} options={ITEM_SORTS} onChange={pickItemSort} />
          ) : (
            <SortChip value={collectionSort} options={COLLECTION_SORTS} onChange={pickCollectionSort} />
          )}
        </View>
      )}
    </View>
  )

  let empty: React.ReactNode = null
  // keys not released (the unlock was dismissed): the way to unlock, not placeholders that never fill
  if (!data.ready && walletLocked) empty = <WalletLockNotice />
  else if (firstLoad) empty = <GridSkeleton items={!!collectionId} width={cardWidth} />
  else if (!data.loaded && data.error)
    empty = (
      <EmptyState
        art={<ErrorArt />}
        title={t('collect_load_failed')}
        body={t('collect_load_failed_body')}
        action={{ label: t('collect_try_again'), onPress: () => void data.reload() }}
      />
    )
  else if (!data.items.length) empty = <EmptyState art={<CollectiblesArt />} title={t('collect_empty_title')} body={t('collect_empty_body')} />
  else if (collectionId && !collection)
    empty = (
      <EmptyState
        art={<NoMatchArt />}
        title={t('collect_collection_gone')}
        body={t('collect_collection_gone_body')}
        action={{ label: t('collect_all_collections'), onPress: () => (router.canGoBack() ? router.back() : router.replace('/collectibles')) }}
      />
    )
  else if (!count)
    empty = (
      <EmptyState
        art={<NoMatchArt />}
        title={t('collect_no_match')}
        body={t('collect_no_match_body')}
        action={{ label: t('collect_clear_search'), onPress: () => setSearch('') }}
      />
    )

  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.textSecondary} />
  const listProps = {
    onScroll,
    scrollEventThrottle,
    numColumns: 2,
    columnWrapperStyle: styles.column,
    contentContainerStyle: [styles.content, { paddingBottom: insets.bottom + spacing.xxxl }],
    ListHeaderComponent: header,
    ListEmptyComponent: <View style={styles.empty}>{empty}</View>,
    refreshControl,
    keyboardShouldPersistTaps: 'handled' as const,
    keyboardDismissMode: 'on-drag' as const,
    initialNumToRender: 8,
    windowSize: 7,
    removeClippedSubviews: true
  }

  const grid = collection ? (
    <FlatList
      key="items"
      data={empty ? [] : shownItems}
      keyExtractor={item => item.outpoint}
      renderItem={({ item }) => (
        <ItemCard item={item} chain={chain} width={cardWidth} locale={locale} onPress={() => setItemParam(item.outpoint)} />
      )}
      {...listProps}
    />
  ) : (
    <FlatList<Collection>
      key="collections"
      data={empty ? [] : collectionId ? [] : shownCollections}
      keyExtractor={row => row.id}
      renderItem={({ item: row }) => (
        <CollectionCard
          row={row}
          chain={chain}
          width={cardWidth}
          locale={locale}
          onPress={() => router.push(collectionHref(row.id))}
        />
      )}
      {...listProps}
    />
  )

  const viewerItem = browseList.find(item => item.outpoint === itemParam)

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: collectionId ? colors.canvasBase : undefined }]}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      {collectionId ? (
        <WalletScreenHeader title={collection?.name ?? t('collect_title')} scrolled={scrolled} />
      ) : (
        <WalletScreenHeader title={t('collect_title')} scrolled={scrolled} />
      )}
      {grid}
      {receiving && data.wallet && (
        <ReceiveSigilSheet
          key={chain}
          wallet={data.wallet}
          originator={data.originator}
          chain={chain}
          onClose={() => setReceiving(false)}
          onImported={() => {
            setReceiving(false)
            void data.reload()
            showToast(t('collect_received', { count: 1 }), { type: 'success' })
          }}
        />
      )}

      <CollectibleViewer
        list={viewerItem ? browseList : []}
        outpoint={itemParam}
        chain={chain}
        receivedAt={receivedAt}
        onBrowse={setItemParam}
        onClose={() => setItemParam(null)}
        onSend={setSending}
        onBurn={setBurning}
        onOpenCollection={
          collectionId
            ? undefined
            : item => {
                setItemParam(null)
                router.push(collectionHref(item.collectionId))
              }
        }
        toast={viewerToast}
        onToast={onToast}
      >
        <SendCollectibleSheet
          item={sending}
          chain={chain}
          wallet={data.wallet}
          originator={data.originator}
          getInbox={data.getInbox}
          onClose={() => setSending(null)}
          onSent={afterMove}
          addPending={data.addPending}
        />
        <BurnCollectibleSheet
          item={burning}
          chain={chain}
          wallet={data.wallet}
          originator={data.originator}
          onClose={() => setBurning(null)}
          onBurned={afterMove}
        />
      </CollectibleViewer>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, gap: GRID_GAP },
  column: { gap: GRID_GAP, paddingHorizontal: GRID_PADDING },
  headerBlock: { paddingHorizontal: GRID_PADDING, paddingTop: spacing.sm, paddingBottom: spacing.xs, gap: spacing.lg },
  subtitle: { ...typography.subhead },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  empty: { flex: 1, justifyContent: 'center' }
})
