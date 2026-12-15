import { classifyNativePath } from '@/utils/nativeIntentPolicy'

const prod = { testLinks: false, dev: false }

describe('which incoming links the app handles', () => {
  it.each([
    ['bsv-browser://quick/pay', 'quick'],
    ['bsv-browser://quick/get-paid', 'quick'],
    ['bsv-browser://copy?code=abc', 'copy'],
    ['bsv-browser://join?w=1&i=2&t=3', 'invite'],
    ['bsv-browser://channel?w=1&c=2', 'invite'],
    ['peerpay:03abc?sats=1', 'peerpay'],
    ['bsv-browser://pair?topic=t', 'pairing'],
    ['bsv-wallet://pair?topic=t', 'pairing'],
    ['https://example.com/a', 'web'],
    ['http://example.com', 'web']
  ])('lets %s through as %s', (url, kind) => {
    expect(classifyNativePath(url, prod)).toBe(kind)
  })

  it.each([
    'bsv-browser://pay',
    'bsv-browser://vault',
    'bsv-browser://settings',
    'bsv-browser://messages/new',
    'bsv-browser://wallet-access',
    'bsv-browser://quick/copy-link',
    'bsv-browser://quick/unknown',
    'bsv-browser://copy-preview?screen=to',
    'bsv-browser://dev-art',
    'bsv-wallet://vault-transfer',
    '/pay?identityKey=03abc',
    'javascript:alert(1)',
    'file:///etc/passwd',
    '',
    'bsv-browser://joinx?w=1',
    'bsv-browser://pairing'
  ])('sends %s to the Browser', url => {
    expect(classifyNativePath(url, prod)).toBe('other')
  })

  it('has no way in for a path that only looks like a handled one', () => {
    expect(classifyNativePath('bsv-browser://evil/join?w=1', prod)).toBe('other')
    expect(classifyNativePath('xbsv-browser://join?w=1', prod)).toBe('other')
    expect(classifyNativePath(null, prod)).toBe('other')
    expect(classifyNativePath(undefined, prod)).toBe('other')
  })

  it('opens test-only links only in test or development builds', () => {
    expect(classifyNativePath('bsv-browser://copy-preview?screen=to', { testLinks: true, dev: false })).toBe('copy-preview')
    expect(classifyNativePath('bsv-browser://dev-art', { testLinks: false, dev: true })).toBe('dev-art')
    expect(classifyNativePath('bsv-browser://dev-art', { testLinks: true, dev: false })).toBe('dev-art')
    expect(classifyNativePath('bsv-browser://dev-art/more', { testLinks: true, dev: true })).toBe('other')
  })
})
