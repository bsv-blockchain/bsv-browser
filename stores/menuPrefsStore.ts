// stores/menuPrefsStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

export type MenuDestination =
  | 'bookmarks'
  | 'history'
  | 'downloads'
  | 'tabs'
  | 'recent'
  | 'wallet'
  | 'messages'
  | 'signins'
  | 'settings'

export const ALL_DESTINATIONS: MenuDestination[] = [
  'wallet',
  'messages',
  'signins',
  'tabs',
  'recent',
  'bookmarks',
  'history',
  'downloads',
  'settings'
]

// v2: new default order (Wallet first); orders saved under v1 start over from it
const STORAGE_KEY = 'menuDestinations_v2'

/**
 * The menu's row of destinations: their order and which are hidden, from the
 * Edit tile at the end of the row (Chrome's pattern).
 */
class MenuPrefsStore {
  order: MenuDestination[] = [...ALL_DESTINATIONS]
  hidden: MenuDestination[] = []

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw)
      // 'connections' (the computer sign-in relay) became 'signins' (sites with wallet access)
      const renamed = (d: unknown) => (d === 'connections' ? 'signins' : d)
      const known = (list: unknown): MenuDestination[] =>
        Array.isArray(list)
          ? list.map(renamed).filter((d): d is MenuDestination => ALL_DESTINATIONS.includes(d as MenuDestination))
          : []
      const order = known(parsed?.order)
      // destinations added in a later version slot in after the one they follow by default
      ALL_DESTINATIONS.forEach((d, i) => {
        if (order.includes(d)) return
        const after = ALL_DESTINATIONS.slice(0, i)
          .reverse()
          .find(p => order.includes(p))
        order.splice(after ? order.indexOf(after) + 1 : 0, 0, d)
      })
      runInAction(() => {
        this.order = order
        this.hidden = known(parsed?.hidden)
      })
    } catch {}
  }

  private save() {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ order: this.order, hidden: this.hidden })).catch(() => {})
  }

  isHidden(d: MenuDestination) {
    return this.hidden.includes(d)
  }

  setHidden(d: MenuDestination, hide: boolean) {
    this.hidden = hide ? [...this.hidden.filter(x => x !== d), d] : this.hidden.filter(x => x !== d)
    this.save()
  }

  move(d: MenuDestination, direction: -1 | 1) {
    const i = this.order.indexOf(d)
    const j = i + direction
    if (i < 0 || j < 0 || j >= this.order.length) return
    const next = [...this.order]
    ;[next[i], next[j]] = [next[j], next[i]]
    this.order = next
    this.save()
  }

  reset() {
    this.order = [...ALL_DESTINATIONS]
    this.hidden = []
    this.save()
  }
}

const menuPrefsStore = new MenuPrefsStore()
export default menuPrefsStore
