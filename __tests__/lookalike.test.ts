import {
  damerauLevenshtein,
  decodeHost,
  findLookalike,
  isSuspiciousIdn,
  normalizeHost,
  registrableDomain
} from '@/utils/lookalike'

describe('normalizeHost', () => {
  it('drops scheme, port, path, trailing dot and a leading www.', () => {
    expect(normalizeHost('https://WWW.PayPal.com:443/login?x=1')).toBe('paypal.com')
    expect(normalizeHost('paypal.com.')).toBe('paypal.com')
    expect(normalizeHost('www.com')).toBe('www.com')
  })
})

describe('registrableDomain', () => {
  it('keeps the last two labels, or three under a two-label suffix', () => {
    expect(registrableDomain('a.b.paypal.com')).toBe('paypal.com')
    expect(registrableDomain('shop.paypal.co.uk')).toBe('paypal.co.uk')
    expect(registrableDomain('alice.github.io')).toBe('alice.github.io')
  })
})

describe('damerauLevenshtein', () => {
  it('counts a swap of neighbours as one edit', () => {
    expect(damerauLevenshtein('paypal', 'papyal')).toBe(1)
    expect(damerauLevenshtein('paypal', 'paypa1')).toBe(1)
    expect(damerauLevenshtein('example', 'exarnple')).toBe(2)
    expect(damerauLevenshtein('abc', 'abc')).toBe(0)
  })
  it('stops early past max', () => {
    expect(damerauLevenshtein('aaaaaaaa', 'bbbbbbbb', 2)).toBe(3)
  })
})

describe('decodeHost', () => {
  it('decodes punycode labels', () => {
    expect(decodeHost('xn--pypal-4ve.com')).toBe('pаypal.com')
    expect(decodeHost('xn--r8jz45g.jp')).toBe('例え.jp')
    expect(decodeHost('xn--caf-dma.fr')).toBe('café.fr')
  })
})

describe('findLookalike', () => {
  const known = ['paypal.com', 'featured.com', 'www.metanetapps.com']

  it('flags one-character typos', () => {
    expect(findLookalike('paypa1.com', known)).toBe('paypal.com')
    expect(findLookalike('papyal.com', known)).toBe('paypal.com')
    expect(findLookalike('www.paypa1.com', known)).toBe('paypal.com')
    expect(findLookalike('paypal.co', known)).toBe('paypal.com')
  })

  it('flags two-character typos on longer hosts', () => {
    expect(findLookalike('metanetapsp.com', known)).toBe('metanetapps.com')
    expect(findLookalike('rnetanetapps.com', known)).toBe('metanetapps.com')
  })

  it('never flags the known host itself, its www form or its subdomains', () => {
    expect(findLookalike('paypal.com', known)).toBeUndefined()
    expect(findLookalike('www.paypal.com', known)).toBeUndefined()
    expect(findLookalike('checkout.paypal.com', known)).toBeUndefined()
    expect(findLookalike('metanetapps.com', known)).toBeUndefined()
  })

  it('flags a known name used on someone else’s domain', () => {
    expect(findLookalike('featured.com.evil.io', known)).toBe('featured.com')
    expect(findLookalike('paypal.com.secure-login.net', known)).toBe('paypal.com')
    expect(findLookalike('paypal-login.evil.io', known)).toBe('paypal.com')
    expect(findLookalike('paypal.io', known)).toBe('paypal.com')
  })

  it('flags punycode that renders like a known host', () => {
    // "pаypal.com" with a Cyrillic а
    expect(findLookalike('xn--pypal-4ve.com', known)).toBe('paypal.com')
    // "gооgle.com" with two Cyrillic о, no known host: the Latin text it imitates
    expect(findLookalike('xn--ggle-55da.com', [])).toBe('google.com')
    // "аррӏе.com", entirely Cyrillic lookalike letters
    expect(findLookalike('xn--80ak6aa92e.com', [])).toBe('apple.com')
  })

  it('flags accented spellings of a known host', () => {
    // "pàypal.com"
    expect(findLookalike('xn--pypal-rqa.com', known)).toBe('paypal.com')
  })

  it('leaves single-script international names alone', () => {
    expect(findLookalike('xn--r8jz45g.jp', known)).toBeUndefined()
    expect(findLookalike('xn--caf-dma.fr', known)).toBeUndefined()
    expect(isSuspiciousIdn('xn--r8jz45g.jp')).toBe(false)
    expect(isSuspiciousIdn('xn--pypal-4ve.com')).toBe(true)
  })

  it('ignores unrelated and short hosts', () => {
    expect(findLookalike('example.org', known)).toBeUndefined()
    expect(findLookalike('x.com', ['y.com'])).toBeUndefined()
    expect(findLookalike('app.evil.io', ['app.io'])).toBeUndefined()
    expect(findLookalike('', known)).toBeUndefined()
  })
})
