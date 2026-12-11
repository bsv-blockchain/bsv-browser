import { makeAutoObservable } from 'mobx'

/**
 * What covers the page while the active tab loads a new one (components/browser/LoadCover):
 *
 *   hold      the page you were on stays, dimmed, until the new one paints (Chrome's and Safari's
 *             "paint holding"): a link or address typed over a page you can see
 *   skeleton  nothing to hold (a new tab, the start page): the site's last snapshot, or a
 *             page-shaped skeleton, until the new page paints
 *
 * Shown by a navigation the person starts, hidden at the new page's first paint (a message from
 * the page, utils/webview/paintSignal.ts), its load end or error, a cancel, or after 20 seconds.
 * Cold tab switches and links from other apps use tabStore.switchLoading, drawn the same way.
 */
export type LoadCoverKind = 'hold' | 'skeleton'

const GIVE_UP_MS = 20000

class LoadCoverStore {
  tabId: number | null = null
  url = ''
  kind: LoadCoverKind = 'skeleton'
  private giveUp: ReturnType<typeof setTimeout> | null = null

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  show(tabId: number, url: string, kind: LoadCoverKind) {
    this.tabId = tabId
    this.url = url
    this.kind = kind
    if (this.giveUp) clearTimeout(this.giveUp)
    this.giveUp = setTimeout(() => this.hide(), GIVE_UP_MS)
  }

  /** Hide it; with a tab, only if it is that tab's (a background tab's load must not hide another's) */
  hide(tabId?: number) {
    if (tabId !== undefined && tabId !== this.tabId) return
    if (this.giveUp) clearTimeout(this.giveUp)
    this.giveUp = null
    this.tabId = null
    this.url = ''
  }
}

const loadCoverStore = new LoadCoverStore()
export default loadCoverStore
