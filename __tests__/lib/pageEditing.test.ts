jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { dismiss: jest.fn() },
  TextInput: { State: { currentlyFocusedInput: () => null } }
}))
jest.mock('@/stores/uiStore', () => ({ __esModule: true, default: { addressFocused: false } }))

import { Keyboard } from 'react-native'
import { closeKeyboardUnlessPageEditing, onPageEditingAnswer } from '@/utils/webview/pageEditing'

describe('closing the keyboard after the address bar', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    ;(Keyboard.dismiss as jest.Mock).mockClear()
  })
  afterEach(() => jest.useRealTimers())

  it('closes it when the page is not being typed in', () => {
    const webview = { injectJavaScript: jest.fn() }
    closeKeyboardUnlessPageEditing(webview)
    jest.advanceTimersByTime(150)
    expect(webview.injectJavaScript).toHaveBeenCalled()
    expect(onPageEditingAnswer('{"type":"__EDITING","editing":false}')).toBe(true)
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1)
    jest.runAllTimers()
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1)
  })

  it('keeps it for a field in the page', () => {
    closeKeyboardUnlessPageEditing({ injectJavaScript: jest.fn() })
    jest.advanceTimersByTime(150)
    onPageEditingAnswer('{"type":"__EDITING","editing":true}')
    jest.runAllTimers()
    expect(Keyboard.dismiss).not.toHaveBeenCalled()
  })

  it('closes it when the page gives no answer, and ignores other messages', () => {
    closeKeyboardUnlessPageEditing({ injectJavaScript: jest.fn() })
    expect(onPageEditingAnswer('{"type":"CWI"}')).toBe(false)
    jest.runAllTimers()
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1)
  })
})
