import loadCoverStore from '@/stores/loadCoverStore'
import { PAINT_MESSAGE, PAINT_SIGNAL_JS } from '@/utils/webview/paintSignal'

describe('load cover', () => {
  afterEach(() => loadCoverStore.hide())

  it('holds a page or shows a skeleton, for one tab', () => {
    loadCoverStore.show(3, 'https://example.com/', 'hold')
    expect(loadCoverStore.tabId).toBe(3)
    expect(loadCoverStore.kind).toBe('hold')
    // another tab's load must not lift it
    loadCoverStore.hide(4)
    expect(loadCoverStore.tabId).toBe(3)
    loadCoverStore.hide(3)
    expect(loadCoverStore.tabId).toBeNull()
  })

  it('the page script sends the message the app listens for, once, from the top frame', () => {
    const sent: string[] = []
    const listeners: Record<string, () => void> = {}
    const win: any = { ReactNativeWebView: { postMessage: (m: string) => sent.push(m) } }
    win.top = win
    const doc = { addEventListener: (name: string, fn: () => void) => (listeners[name] = fn) }
    jest.useFakeTimers()
    Function('window', 'document', 'PerformanceObserver', PAINT_SIGNAL_JS)(win, doc, undefined)
    listeners.DOMContentLoaded()
    jest.runAllTimers()
    listeners.DOMContentLoaded()
    jest.runAllTimers()
    jest.useRealTimers()
    expect(sent).toEqual([PAINT_MESSAGE])
  })
})
