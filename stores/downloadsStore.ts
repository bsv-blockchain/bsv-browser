// stores/downloadsStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

export interface DownloadRecord {
  id: string
  name: string
  /** file:// URI in Documents/Downloads */
  uri: string
  mimeType?: string
  size?: number
  /** the page it came from */
  source?: string
  at: number
}

const STORAGE_KEY = 'downloads_v1'

/** Files the browser has downloaded and kept (Menu → Downloads). */
class DownloadsStore {
  items: DownloadRecord[] = []

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      if (Array.isArray(parsed)) runInAction(() => (this.items = parsed))
    } catch {}
  }

  private save() {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.items)).catch(() => {})
  }

  add(record: DownloadRecord) {
    this.items = [record, ...this.items.filter(d => d.uri !== record.uri)]
    this.save()
  }

  /** put a removed record back in date order (Undo) */
  restore(record: DownloadRecord) {
    if (this.items.some(d => d.id === record.id)) return
    this.items = [...this.items, record].sort((a, b) => b.at - a.at)
    this.save()
  }

  remove(id: string) {
    this.items = this.items.filter(d => d.id !== id)
    this.save()
  }

  /** drop records whose file is gone (deleted in the Files app) */
  prune(exists: (uri: string) => boolean) {
    const next = this.items.filter(d => exists(d.uri))
    if (next.length !== this.items.length) {
      this.items = next
      this.save()
    }
  }
}

const downloadsStore = new DownloadsStore()
export default downloadsStore
