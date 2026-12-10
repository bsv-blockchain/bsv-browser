// stores/textSizeStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

const STORAGE_KEY = 'textSizeByHost'
const DEFAULT_KEY = 'textSizeDefault'
export const TEXT_SIZE_STEPS = [75, 85, 100, 115, 130, 150, 175, 200] as const
export const DEFAULT_TEXT_SIZE = 100

/**
 * Text size, remembered per site (••• → Text size). Applied as the WebView's
 * textZoom on Android and as -webkit-text-size-adjust on iOS (see
 * textSizeScript), so pages reflow rather than being pinch-scaled.
 */
class TextSizeStore {
  byHost: Record<string, number> = {}
  /** Settings → Default text size: used for every site without its own size */
  defaultPercent = DEFAULT_TEXT_SIZE

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const def = Number(await AsyncStorage.getItem(DEFAULT_KEY))
      if (def) runInAction(() => (this.defaultPercent = def))
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') runInAction(() => (this.byHost = parsed))
      }
    } catch {}
  }

  percentFor(host: string): number {
    return (host && this.byHost[host]) || this.defaultPercent
  }

  /** Step the size up (+1) or down (-1) for a site; returns the new percentage. */
  step(host: string, direction: 1 | -1): number {
    const current = this.percentFor(host)
    const index = TEXT_SIZE_STEPS.findIndex(s => s >= current)
    const at = index === -1 ? TEXT_SIZE_STEPS.length - 1 : index
    const next = TEXT_SIZE_STEPS[Math.min(TEXT_SIZE_STEPS.length - 1, Math.max(0, at + direction))]
    this.set(host, next)
    return next
  }

  set(host: string, percent: number) {
    if (!host) return
    const next = { ...this.byHost }
    if (percent === this.defaultPercent) delete next[host]
    else next[host] = percent
    this.byHost = next
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {})
  }

  /** Step the default size for all sites; returns the new percentage. */
  stepDefault(direction: 1 | -1): number {
    const index = TEXT_SIZE_STEPS.findIndex(s => s >= this.defaultPercent)
    const at = index === -1 ? TEXT_SIZE_STEPS.length - 1 : index
    this.defaultPercent = TEXT_SIZE_STEPS[Math.min(TEXT_SIZE_STEPS.length - 1, Math.max(0, at + direction))]
    AsyncStorage.setItem(DEFAULT_KEY, String(this.defaultPercent)).catch(() => {})
    return this.defaultPercent
  }
}

/** JS that applies a text size to the page in place (iOS path; harmless on Android). */
export function textSizeScript(percent: number): string {
  return `(function(){try{var s=document.documentElement.style;s.webkitTextSizeAdjust='${percent}%';s.textSizeAdjust='${percent}%';}catch(e){}})();true;`
}

const textSizeStore = new TextSizeStore()
export default textSizeStore
