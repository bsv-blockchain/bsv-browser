import { isDefaultHomepage } from '@/shared/constants'

describe('isDefaultHomepage', () => {
  it('knows every address of the old web landing page', () => {
    for (const url of [
      'https://mobile.bsvb.tech/landing.html',
      'http://mobile.bsvb.tech/landing.html?x=1#top',
      'https://mobile.bsvb.tech',
      'https://mobile.bsvb.tech/',
      'https://www.mobile.bsvb.tech/landing',
      'https://mobile.bsvb.tech/index.html'
    ]) {
      expect(isDefaultHomepage(url)).toBe(true)
    }
  })

  it("leaves the site's other pages and other sites alone", () => {
    expect(isDefaultHomepage('https://mobile.bsvb.tech/docs')).toBe(false)
    expect(isDefaultHomepage('https://mobile.bsvb.tech.evil.com/')).toBe(false)
    expect(isDefaultHomepage('https://metanetapps.com')).toBe(false)
    expect(isDefaultHomepage(null)).toBe(false)
  })
})
