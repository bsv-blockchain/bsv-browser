// stores/tipsStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

/**
 * One-time tips for the things you can't see: the address bar's gestures and
 * the command palette. Raycast-style progressive discovery — never on the
 * first launch, at most one per session, each shown once, only after a page
 * has finished loading (so it never covers something loading).
 */
export const TIPS = ['tip_palette', 'tip_compact_bar', 'tip_back_history', 'tip_long_press'] as const
export type TipKey = (typeof TIPS)[number]

const STORAGE_KEY = 'tipsState'
const MIN_LAUNCHES = 2
const DELAY_AFTER_LOAD_MS = 1500

class TipsStore {
  current: TipKey | null = null
  private seen = new Set<TipKey>()
  private launches = 0
  private shownThisSession = false
  private ready = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : {}
      const seen: TipKey[] = Array.isArray(parsed.seen) ? parsed.seen : []
      const launches = (Number(parsed.launches) || 0) + 1
      runInAction(() => {
        this.seen = new Set(seen.filter(k => (TIPS as readonly string[]).includes(k)))
        this.launches = launches
        this.ready = true
      })
      this.save()
    } catch {}
  }

  private save() {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ seen: [...this.seen], launches: this.launches })).catch(() => {})
  }

  /** Called when a web page finishes loading in the active tab. */
  onPageLoaded() {
    if (!this.ready || this.shownThisSession || this.launches < MIN_LAUNCHES) return
    const next = TIPS.find(k => !this.seen.has(k))
    if (!next) return
    this.shownThisSession = true
    setTimeout(() => runInAction(() => (this.current = next)), DELAY_AFTER_LOAD_MS)
  }

  dismiss() {
    if (!this.current) return
    this.seen.add(this.current)
    this.current = null
    this.save()
  }
}

const tipsStore = new TipsStore()
export default tipsStore
