// stores/BookmarkStore.tsx
import { makeAutoObservable, runInAction } from 'mobx'
import { Bookmark } from '@/shared/types/browser'
import { defaultBookmarks } from '@/shared/constants'
import AsyncStorage from '@react-native-async-storage/async-storage'
import tabStore from './TabStore'
import { isValidUrl } from '@/utils/generalHelpers'
import { Platform } from 'react-native'

/** Bump when a bookmark is added to defaultBookmarks, so existing installs receive it once. */
const DEFAULT_BOOKMARKS_VERSION = 2
const DEFAULT_BOOKMARKS_KEY = 'defaultBookmarksVersion'

export class BookmarkStore {
  bookmarks: Bookmark[] = []

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    if (typeof window === 'undefined' || Platform.OS == null) {
      return
    }
    this.loadBookmarks()
  }

  addBookmark(title: string, url: string) {
    if (!this.bookmarks.find(b => b.url === url)) {
      this.bookmarks.push({ title, url, added: Date.now() })
      this.saveBookmarks()
    }
  }

  editBookmark(url: string, newTitle: string, newUrl: string) {
    const bookmark = this.bookmarks.find(b => b.url === url)
    if (bookmark) {
      bookmark.title = newTitle || bookmark.title
      bookmark.url = newUrl && isValidUrl(newUrl) ? newUrl : bookmark.url
      bookmark.added = Date.now()
      this.saveBookmarks()
    }
  }

  removeBookmark(url: string) {
    this.bookmarks = this.bookmarks.filter(b => b.url !== url)
    this.saveBookmarks()
  }

  /** Pinned bookmarks are the favourites on the new-tab page, in pin order. */
  get pinned(): Bookmark[] {
    return this.bookmarks.filter(b => b.pinned)
  }

  isPinned(url: string): boolean {
    return !!this.bookmarks.find(b => b.url === url)?.pinned
  }

  /** Pin a site to the start page (bookmarking it if it isn't yet), or unpin it. */
  togglePin(title: string, url: string): boolean {
    let bookmark = this.bookmarks.find(b => b.url === url)
    if (!bookmark) {
      this.addBookmark(title, url)
      bookmark = this.bookmarks.find(b => b.url === url)
    }
    if (!bookmark) return false
    const pinned = !bookmark.pinned
    this.bookmarks = this.bookmarks.map(b => (b.url === url ? { ...b, pinned } : b))
    this.saveBookmarks()
    return pinned
  }

  /** Edit a bookmark's name, address and folder (Bookmarks hub → Edit). */
  updateBookmark(url: string, patch: { title: string; url: string; folder?: string }) {
    const folder = patch.folder?.trim() || undefined
    this.bookmarks = this.bookmarks.map(b =>
      b.url === url ? { ...b, title: patch.title.trim() || patch.url, url: patch.url.trim(), folder } : b
    )
    this.saveBookmarks()
  }

  /** Remove several bookmarks at once (Bookmarks hub → Select); returns them for Undo. */
  removeBookmarks(urls: string[]): Bookmark[] {
    const set = new Set(urls)
    const removed = this.bookmarks.filter(b => set.has(b.url))
    this.bookmarks = this.bookmarks.filter(b => !set.has(b.url))
    this.saveBookmarks()
    return removed
  }

  /** Folder names in use, sorted. */
  get folders(): string[] {
    return [...new Set(this.bookmarks.map(b => b.folder).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b))
  }

  /** Put back a bookmark removed a moment ago (Undo). */
  restoreBookmark(bookmark: Bookmark) {
    this.restoreBookmarks([bookmark])
  }

  restoreBookmarks(list: Bookmark[]) {
    const have = new Set(this.bookmarks.map(b => b.url))
    this.bookmarks = [...this.bookmarks, ...list.filter(b => !have.has(b.url))]
    this.saveBookmarks()
  }

  /** Add bookmarks from an imported file, skipping URLs already saved; returns how many were added. */
  importBookmarks(list: { title: string; url: string; folder?: string; added?: number }[]): number {
    const have = new Set(this.bookmarks.map(b => b.url))
    const fresh: Bookmark[] = []
    for (const b of list) {
      if (!b.url || have.has(b.url) || !isValidUrl(b.url)) continue
      have.add(b.url)
      fresh.push({
        title: b.title || b.url,
        url: b.url,
        added: b.added || Date.now(),
        ...(b.folder ? { folder: b.folder } : {})
      })
    }
    if (fresh.length) {
      this.bookmarks = [...this.bookmarks, ...fresh]
      this.saveBookmarks()
    }
    return fresh.length
  }

  clearBookmarks() {
    this.bookmarks = []
    this.saveBookmarks()
  }

  openBookmark(url: string) {
    tabStore.newTab(url)
  }

  async saveBookmarks() {
    await AsyncStorage.setItem('bookmarks', JSON.stringify(this.bookmarks))
  }

  async loadBookmarks() {
    const savedBookmarks = await AsyncStorage.getItem('bookmarks')
    const seeded = Number(await AsyncStorage.getItem(DEFAULT_BOOKMARKS_KEY)) || 0
    runInAction(() => {
      if (savedBookmarks) {
        this.bookmarks = JSON.parse(savedBookmarks)
        // installs from before a default was added get it once; a deleted one stays deleted
        if (seeded < DEFAULT_BOOKMARKS_VERSION) {
          const missing = defaultBookmarks.filter(d => !this.bookmarks.some(b => b.url === d.url))
          if (missing.length) this.bookmarks = [...this.bookmarks, ...missing.map(d => ({ ...d, added: Date.now() }))]
        }
      } else {
        this.bookmarks = defaultBookmarks.map(d => ({ ...d, added: Date.now() }))
      }
    })
    if (!savedBookmarks || seeded < DEFAULT_BOOKMARKS_VERSION) {
      this.saveBookmarks()
      AsyncStorage.setItem(DEFAULT_BOOKMARKS_KEY, String(DEFAULT_BOOKMARKS_VERSION)).catch(() => {})
    }
  }
}

const bookmarkStore = new BookmarkStore()
export default bookmarkStore
