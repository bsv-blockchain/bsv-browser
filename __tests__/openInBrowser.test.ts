import { Alert } from 'react-native'
import { openInBrowser } from '@/components/wallet/messages/openInBrowser'

jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn() } }))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve()) }))
jest.mock('@/stores/TabStore', () => ({ __esModule: true, default: { raiseLoadingForUrl: jest.fn(), newTab: jest.fn() } }))

const WARNING = 'This address uses letters that look like others. Check it before you open it.'

describe('opening a link from a message', () => {
  let alert: jest.SpyInstance
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  })
  afterEach(() => alert.mockRestore())

  const shown = () => alert.mock.calls[0][1] as string

  it('shows the address on its own for an ordinary site', () => {
    openInBrowser('https://paypal.com/login')
    expect(shown()).toBe('paypal.com')
  })

  it('warns when the address is spelt with letters that only look Latin', () => {
    // Cyrillic "раураl": reads as paypal.com
    openInBrowser('https://раураl.com/login')
    expect(shown()).toContain(WARNING)
  })

  it('warns for the same address already in xn-- form', () => {
    openInBrowser('https://xn--pypal-4ve.com/')
    expect(shown()).toBe(`xn--pypal-4ve.com\n\n${WARNING}`)
  })

  it('does not warn for a real single-script international name', () => {
    openInBrowser('https://xn--r8jz45g.jp/')
    expect(shown()).not.toContain(WARNING)
  })

  it('shows nothing for a link that is not a web address', () => {
    openInBrowser('javascript:alert(1)')
    expect(alert).not.toHaveBeenCalled()
  })
})
