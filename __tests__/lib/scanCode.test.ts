jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/QRScanner', () => () => null)
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/Toast', () => ({ showToast: jest.fn() }))
jest.mock('@bsv/expo-wallet-toolbox/core/pay/rails', () => ({
  classifyScan: (text: string) =>
    /^0[23][0-9a-f]{64}$/i.test(text) ? { kind: 'handle', identityKey: text.toLowerCase() } : /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(text) ? { kind: 'address', address: text } : null
}))

import { routeScan } from '@/components/browser/ScanCode'

describe('routeScan', () => {
  it('opens websites in a tab, bare domains over https', () => {
    expect(routeScan('https://example.com/a?b=1')).toEqual({ kind: 'web', url: 'https://example.com/a?b=1' })
    expect(routeScan(' example.com/page ')).toEqual({ kind: 'web', url: 'https://example.com/page' })
  })

  it('sends payment codes to Pay', () => {
    const key = '02' + 'a'.repeat(64)
    expect(routeScan(key)).toEqual({ kind: 'pay', path: `/pay?identityKey=${key}` })
    expect(routeScan('1BoatSLRHtKNngkdXEeobR76b53LETtpyT')).toEqual({ kind: 'pay', path: '/pay?address=1BoatSLRHtKNngkdXEeobR76b53LETtpyT' })
    expect(routeScan('peerpay:abc')?.kind).toBe('pay')
  })

  it('opens a desktop sign-in code on its approval screen', () => {
    const q = '?topic=t1&backendIdentityKey=02ab&protocolID=x&origin=https%3A%2F%2Fexample.com&expiry=9'
    expect(routeScan(`bsv-browser://pair${q}`)).toEqual({ kind: 'sign-in', path: `/pair${q}` })
    expect(routeScan(`BSV-WALLET://pair${q}`)).toEqual({ kind: 'sign-in', path: `/pair${q}` })
    expect(routeScan('bsv-browser://pairing')).toBeNull()
  })

  it('refuses anything else, and numbers are not domains', () => {
    expect(routeScan('hello there')).toBeNull()
    expect(routeScan('1.5')).toBeNull()
  })
})
