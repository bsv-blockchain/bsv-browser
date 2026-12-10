import { isDefaultHomepage } from '@/shared/constants'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { HistoryEntry } from '@/shared/types/browser'
import { kNEW_TAB_URL } from '@/shared/constants'
import { isValidUrl } from '@/utils/generalHelpers'

const HISTORY_KEY = 'history'

export function useHistory(
  getItem: (key: string) => Promise<string | null>,
  setItem: (key: string, value: string) => Promise<void>
) {
  const loadHistory = useCallback(async (): Promise<HistoryEntry[]> => {
    const raw = await getItem(HISTORY_KEY)
    const data = raw ? (JSON.parse(raw) as HistoryEntry[]) : []
    // the default homepage is the native home page now; drop visits earlier versions recorded
    return data.filter(h => !isDefaultHomepage(h.url)).map(h => ({
      ...h,
      url: isValidUrl(h.url) ? h.url : kNEW_TAB_URL
    }))
  }, [getItem])

  const [history, setHistory] = useState<HistoryEntry[]>([])

  // Keep a ref in sync with state so that callbacks always read the
  // latest history array instead of a stale closure snapshot.
  const historyRef = useRef<HistoryEntry[]>(history)
  useEffect(() => {
    historyRef.current = history
  }, [history])

  useEffect(() => {
    loadHistory().then(setHistory)
  }, [loadHistory])

  const saveHistory = useCallback(
    async (list: HistoryEntry[]) => {
      historyRef.current = list
      setHistory(list)
      await setItem(HISTORY_KEY, JSON.stringify(list))
    },
    [setItem]
  )

  const pushHistory = useCallback(
    async (entry: HistoryEntry) => {
      // the default homepage is drawn as the native home page, which (like Brave's) isn't history
      if (isDefaultHomepage(entry.url)) return
      const current = historyRef.current
      if (current.length && current[0].url.replace(/\/$/, '') === entry.url.replace(/\/$/, '')) return
      const next = [entry, ...current].slice(0, 500)
      await saveHistory(next)
    },
    [saveHistory]
  )

  /** Removes every entry for the URL and returns them, so the removal can be undone. */
  const removeHistoryItem = useCallback(
    async (url: string): Promise<HistoryEntry[]> => {
      const removed = historyRef.current.filter(h => h.url === url)
      const next = historyRef.current.filter(h => h.url !== url)
      await saveHistory(next)
      return removed
    },
    [saveHistory]
  )

  /** Undo a removal: put the entries back in time order. */
  const restoreHistoryEntries = useCallback(
    async (entries: HistoryEntry[]) => {
      if (entries.length === 0) return
      const next = [...historyRef.current, ...entries].sort((a, b) => b.timestamp - a.timestamp).slice(0, 500)
      await saveHistory(next)
    },
    [saveHistory]
  )

  const clearHistory = useCallback(async () => {
    await saveHistory([])
  }, [saveHistory])

  /** Clear what was visited since a moment in time (Clear history → Last hour / Today / Last 7 days). */
  const clearHistorySince = useCallback(
    async (since: number) => {
      await saveHistory(historyRef.current.filter(h => h.timestamp < since))
    },
    [saveHistory]
  )

  /** Remove specific entries (Select → Delete); returns them for Undo. */
  const removeHistoryEntries = useCallback(
    async (keys: Set<string>): Promise<HistoryEntry[]> => {
      const key = (h: HistoryEntry) => `${h.url}|${h.timestamp}`
      const removed = historyRef.current.filter(h => keys.has(key(h)))
      await saveHistory(historyRef.current.filter(h => !keys.has(key(h))))
      return removed
    },
    [saveHistory]
  )

  return {
    history,
    pushHistory,
    removeHistoryItem,
    restoreHistoryEntries,
    clearHistory,
    clearHistorySince,
    removeHistoryEntries
  }
}
