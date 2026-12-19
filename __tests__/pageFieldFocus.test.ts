/**
 * @jest-environment jsdom
 */
import { pageFieldFocusScript } from '@/utils/webview/pageFieldFocus'

// Runs the injected script in a real DOM, the way the WebView does, and reads
// what it posts to the app.

let posted: Array<{ type: string; focused: boolean }>

beforeAll(() => {
  posted = []
  ;(window as any).ReactNativeWebView = { postMessage: (data: string) => posted.push(JSON.parse(data)) }
  // eslint-disable-next-line no-new-func
  new Function(pageFieldFocusScript)()
})

beforeEach(() => {
  ;(document.activeElement as HTMLElement | null)?.blur()
  document.body.innerHTML = `
    <input id="text" />
    <input id="email" type="email" />
    <input id="box" type="checkbox" />
    <input id="locked" readonly />
    <textarea id="area"></textarea>
    <div id="rich" contenteditable="true"></div>
    <button id="btn">Go</button>`
  posted.length = 0
})

const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const el = (id: string) => document.getElementById(id) as HTMLElement

describe('page text-field focus', () => {
  it('reports focus on text inputs and textareas', async () => {
    el('text').focus()
    expect(posted).toEqual([{ type: 'PAGE_FIELD_FOCUS', focused: true }])
    el('text').blur()
    await flush()
    expect(posted.at(-1)).toEqual({ type: 'PAGE_FIELD_FOCUS', focused: false })
    el('area').focus()
    expect(posted.at(-1)).toEqual({ type: 'PAGE_FIELD_FOCUS', focused: true })
    el('area').blur()
    await flush()
  })

  it('ignores controls that bring up no keyboard, and read-only fields', async () => {
    el('box').focus()
    el('btn').focus()
    el('locked').focus()
    await flush()
    expect(posted).toEqual([])
  })

  it('stays focused, with no flicker, when moving from one field to the next', async () => {
    el('text').focus()
    el('email').focus()
    await flush()
    expect(posted).toEqual([{ type: 'PAGE_FIELD_FOCUS', focused: true }])
    el('email').blur()
    await flush()
    expect(posted.at(-1)).toEqual({ type: 'PAGE_FIELD_FOCUS', focused: false })
  })

  it('reports the field as gone when the page is left', async () => {
    el('text').focus()
    window.dispatchEvent(new Event('pagehide'))
    expect(posted.at(-1)).toEqual({ type: 'PAGE_FIELD_FOCUS', focused: false })
    el('text').blur()
    await flush()
  })
})
