import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

/** The start page's sections that can be turned off (Customise start page, Safari's pattern) */
export type StartSection = 'stats' | 'favourites' | 'frequent' | 'recent' | 'apps' | 'background'

export const START_SECTIONS: StartSection[] = ['stats', 'favourites', 'frequent', 'recent', 'apps', 'background']

const STORAGE_KEY = 'startPageHidden'
const HIDDEN_SITES_KEY = 'startPageHiddenSites'

class StartPagePrefsStore {
  hidden: StartSection[] = []
  /** sites the person chose not to see under Frequently visited, by host */
  hiddenSites: string[] = []

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      const known = Array.isArray(parsed) ? parsed.filter((s): s is StartSection => START_SECTIONS.includes(s)) : []
      runInAction(() => (this.hidden = known))
      const sites: unknown = JSON.parse((await AsyncStorage.getItem(HIDDEN_SITES_KEY)) ?? '[]')
      if (Array.isArray(sites)) runInAction(() => (this.hiddenSites = sites.filter(s => typeof s === 'string')))
    } catch {}
  }

  shows(section: StartSection) {
    return !this.hidden.includes(section)
  }

  hidesSite(host: string) {
    return this.hiddenSites.includes(host)
  }

  hideSite(host: string, hide = true) {
    this.hiddenSites = hide
      ? [...this.hiddenSites.filter(h => h !== host), host]
      : this.hiddenSites.filter(h => h !== host)
    AsyncStorage.setItem(HIDDEN_SITES_KEY, JSON.stringify(this.hiddenSites)).catch(() => {})
  }

  showHiddenSites() {
    this.hiddenSites = []
    AsyncStorage.removeItem(HIDDEN_SITES_KEY).catch(() => {})
  }

  set(section: StartSection, show: boolean) {
    this.hidden = show ? this.hidden.filter(s => s !== section) : [...this.hidden.filter(s => s !== section), section]
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.hidden)).catch(() => {})
  }
}

const startPagePrefsStore = new StartPagePrefsStore()
export default startPagePrefsStore
