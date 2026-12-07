// stores/quicklinksStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'
import { SEARCH_ENGINES } from '@/shared/constants'

export interface Quicklink {
  /** what's typed before the query, e.g. "g" in "g bitcoin" */
  keyword: string
  label: string
  /** the URL to open, with %s where the query goes */
  urlTemplate: string
  builtIn?: boolean
}

const STORAGE_KEY = 'quicklinks'

/** One short keyword per search engine the browser already knows. */
const ENGINE_KEYWORDS: Record<string, string> = {
  brave: 'br',
  google: 'g',
  bing: 'b',
  duckduckgo: 'ddg',
  startpage: 'sp'
}

const BUILT_IN: Quicklink[] = SEARCH_ENGINES.filter(e => ENGINE_KEYWORDS[e.id]).map(e => ({
  keyword: ENGINE_KEYWORDS[e.id],
  label: e.label,
  urlTemplate: e.urlTemplate,
  builtIn: true
}))

/**
 * Search keywords, Raycast-style: "g bitcoin" searches Google, "ddg …"
 * DuckDuckGo, and any keyword a person adds in Settings → Quicklinks opens
 * their own URL with the query in place of %s.
 */
class QuicklinksStore {
  custom: Quicklink[] = []

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      if (Array.isArray(parsed)) runInAction(() => (this.custom = parsed.filter(isQuicklink)))
    } catch {}
  }

  private save() {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.custom)).catch(() => {})
  }

  get all(): Quicklink[] {
    // a custom keyword overrides a built-in one with the same keyword
    const customKeys = new Set(this.custom.map(q => q.keyword))
    return [...this.custom, ...BUILT_IN.filter(q => !customKeys.has(q.keyword))]
  }

  /** "g bitcoin" → the quicklink and the query, when the first word is a keyword. */
  match(text: string): { link: Quicklink; query: string } | null {
    const m = /^(\S+)\s+(.+)$/.exec(text.trim())
    if (!m) return null
    const link = this.all.find(q => q.keyword.toLowerCase() === m[1].toLowerCase())
    return link ? { link, query: m[2].trim() } : null
  }

  urlFor(link: Quicklink, query: string): string {
    return link.urlTemplate.replace('%s', encodeURIComponent(query))
  }

  /** Returns an error key when the quicklink can't be saved, otherwise null. */
  add(keyword: string, label: string, urlTemplate: string): string | null {
    const k = keyword.trim().toLowerCase()
    let url = urlTemplate.trim()
    if (!/^\S+$/.test(k)) return 'quicklink_err_keyword'
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url
    if (!/^https?:\/\/\S+$/i.test(url) || !url.includes('%s')) return 'quicklink_err_url'
    this.custom = [
      { keyword: k, label: label.trim() || k, urlTemplate: url },
      ...this.custom.filter(q => q.keyword !== k)
    ]
    this.save()
    return null
  }

  remove(keyword: string) {
    this.custom = this.custom.filter(q => q.keyword !== keyword)
    this.save()
  }
}

function isQuicklink(q: any): q is Quicklink {
  return q && typeof q.keyword === 'string' && typeof q.urlTemplate === 'string' && typeof q.label === 'string'
}

const quicklinksStore = new QuicklinksStore()
export default quicklinksStore
