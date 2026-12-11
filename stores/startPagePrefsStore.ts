import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

/** The start page's sections that can be turned off (Customise start page, Safari's pattern) */
export type StartSection = 'stats' | 'favourites' | 'frequent' | 'recent' | 'apps' | 'background'

export const START_SECTIONS: StartSection[] = ['stats', 'favourites', 'frequent', 'recent', 'apps', 'background']

const STORAGE_KEY = 'startPageHidden'

class StartPagePrefsStore {
  hidden: StartSection[] = []
  /** the Customise sheet is open (drawn above the browser's chrome, from app/index.tsx) */
  customising = false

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
    } catch {}
  }

  openCustomise() {
    this.customising = true
  }

  closeCustomise() {
    this.customising = false
  }

  shows(section: StartSection) {
    return !this.hidden.includes(section)
  }

  set(section: StartSection, show: boolean) {
    this.hidden = show ? this.hidden.filter(s => s !== section) : [...this.hidden.filter(s => s !== section), section]
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.hidden)).catch(() => {})
  }
}

const startPagePrefsStore = new StartPagePrefsStore()
export default startPagePrefsStore
