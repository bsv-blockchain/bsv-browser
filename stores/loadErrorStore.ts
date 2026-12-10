// stores/loadErrorStore.ts
import { makeAutoObservable } from 'mobx'

export type LoadErrorKind = 'offline' | 'host' | 'timeout' | 'lost' | 'insecure' | 'generic' | 'dangerous'

export interface LoadError {
  kind: LoadErrorKind
  url: string
}

/**
 * WebKit (negative NSURLError codes) and Android WebView (negative ERROR_*
 * codes) mapped to the few things a person can act on.
 */
export function errorKind(code: number): LoadErrorKind {
  switch (code) {
    case -1009: // NSURLErrorNotConnectedToInternet
    case -1020: // NSURLErrorDataNotAllowed
      return 'offline'
    case -1003: // NSURLErrorCannotFindHost
    case -1004: // NSURLErrorCannotConnectToHost
    case -2: // Android ERROR_HOST_LOOKUP
    case -6: // Android ERROR_CONNECT
      return 'host'
    case -1001: // NSURLErrorTimedOut
    case -8: // Android ERROR_TIMEOUT
      return 'timeout'
    case -1005: // NSURLErrorNetworkConnectionLost
      return 'lost'
    case -1200: // NSURLErrorSecureConnectionFailed
    case -1201:
    case -1202:
    case -1203:
    case -1204:
    case -11: // Android ERROR_FAILED_SSL_HANDSHAKE
    case -5: // Android ERROR_PROXY_AUTHENTICATION / SSL on some builds
      return 'insecure'
    default:
      return 'generic'
  }
}

/** The last failed load per tab, shown as a native error screen over the page. */
class LoadErrorStore {
  byTab: Record<number, LoadError> = {}

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  set(tabId: number, error: LoadError) {
    this.byTab = { ...this.byTab, [tabId]: error }
  }

  clear(tabId: number) {
    if (!(tabId in this.byTab)) return
    const next = { ...this.byTab }
    delete next[tabId]
    this.byTab = next
  }
}

const loadErrorStore = new LoadErrorStore()
export default loadErrorStore
