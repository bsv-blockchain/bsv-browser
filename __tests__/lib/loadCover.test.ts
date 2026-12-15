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

  // Runs the page script against a stand-in page; returns what it posted and whether it hid the page
  function runPage({ protocol = 'https:', errorPage = false } = {}) {
    const sent: string[] = []
    const styles: string[] = []
    const listeners: Record<string, () => void> = {}
    const win: any = { ReactNativeWebView: { postMessage: (m: string) => sent.push(m) } }
    win.top = win
    const doc = {
      addEventListener: (name: string, fn: () => void) => (listeners[name] = fn),
      getElementById: (id: string) => (errorPage && id === 'main-frame-error' ? {} : null),
      body: { className: errorPage ? 'neterror' : '' },
      createElement: () => ({ textContent: '' }),
      head: { appendChild: (el: { textContent: string }) => styles.push(el.textContent) }
    }
    jest.useFakeTimers()
    Function('window', 'document', 'PerformanceObserver', 'location', PAINT_SIGNAL_JS)(win, doc, undefined, { protocol })
    listeners.DOMContentLoaded?.()
    jest.runAllTimers()
    listeners.DOMContentLoaded?.()
    jest.runAllTimers()
    jest.useRealTimers()
    return { sent, hidden: styles.length > 0 }
  }

  it('the page script sends the message the app listens for, once, from the top frame', () => {
    expect(runPage().sent).toEqual([PAINT_MESSAGE])
  })

  it('stops the hidden default homepage taking focus, and only that page', () => {
    const run = (hostname: string, pathname: string) => {
      const proto = { focus: () => 'focused' }
      const win: any = { ReactNativeWebView: { postMessage: () => {} } }
      win.top = win
      const doc = { addEventListener: () => {}, getElementById: () => null, body: { className: '' } }
      Function('window', 'document', 'PerformanceObserver', 'location', 'HTMLElement', PAINT_SIGNAL_JS)(
        win,
        doc,
        undefined,
        { protocol: 'https:', hostname, pathname },
        { prototype: proto }
      )
      return proto.focus()
    }
    expect(run('mobile.bsvb.tech', '/landing.html')).toBeUndefined()
    expect(run('mobile.bsvb.tech', '/docs')).toBe('focused')
    expect(run('example.com', '/')).toBe('focused')
  })

  it("never counts Android's own error page, and hides it", () => {
    expect(runPage({ errorPage: true })).toEqual({ sent: [], hidden: true })
    expect(runPage({ protocol: 'chrome-error:' })).toEqual({ sent: [], hidden: true })
  })
})
