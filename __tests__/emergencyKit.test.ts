import { emergencyKitHtml, escapeHtml, phraseBoxes, safeSvg, shortIdentityKey, type KitLabels } from '@/utils/emergencyKit'
import { kitLabels } from '@/utils/printEmergencyKit'
import { BRAND_NAME } from '@/utils/brand'

jest.mock('@/context/i18n/browserTranslations', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en' } }))

const KEY = '02' + 'ab'.repeat(32)
const labels: KitLabels = kitLabels((key, options) => (options ? `${key}:${JSON.stringify(options)}` : key), '8 December 2026')
const twelve = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const twentyFour = `${twelve} ${twelve}`
const QR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h1v1H0z"/></svg>'

const html = (phrase = twelve, extra: Partial<Parameters<typeof emergencyKitHtml>[0]> = {}) =>
  emergencyKitHtml({ lang: 'en', dir: 'ltr', labels, walletName: 'Savings', identityKey: KEY, identityQrSvg: QR, phrase, ...extra })

describe('the emergency kit page', () => {
  it('numbers every word in order, for 12 and 24 words', () => {
    expect(phraseBoxes(twelve)).toHaveLength(12)
    expect(phraseBoxes(twentyFour)).toHaveLength(24)
    const page = html(twentyFour)
    expect((page.match(/<li><span class="n">/g) || []).length).toBe(24)
    expect(page).toContain('<span class="n">24</span><span class="word mono">yellow</span>')
  })

  it('carries the brand, the Identifier and its QR code, how to restore and where to keep it', () => {
    const page = html()
    expect(page).toContain(BRAND_NAME)
    expect(page).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="64"') // the mark
    expect(page).toContain(shortIdentityKey(KEY))
    expect(page).toContain(KEY)
    expect(page).toContain('M0 0h1v1H0z')
    for (const key of ['sec_kit_restore_heading', 'sec_kit_restore_phrase', 'sec_kit_where_heading', 'sec_kit_where_safe', 'sec_kit_where_trusted', 'sec_kit_where_digital', 'sec_kit_store_title']) {
      expect(page).toContain(key)
    }
  })

  it('never puts the phrase in the title (a saved PDF’s name)', () => {
    const title = html().match(/<title>(.*)<\/title>/)![1]
    expect(title).toBe('sec_kit_doc_title')
    expect(title).not.toContain('legal')
  })

  it('escapes what it is given and drops anything that is not plain SVG', () => {
    const page = html(twelve, { walletName: '<img src=x onerror=alert(1)>' })
    expect(page).not.toContain('<img')
    expect(page).toContain('&lt;img')
    expect(escapeHtml(`"'&`)).toBe('&quot;&#39;&amp;')
    expect(safeSvg('<svg><script>alert(1)</script></svg>')).toBe('')
    expect(safeSvg('<svg onload="x()"></svg>')).toBe('')
    expect(safeSvg('<?xml version="1.0"?>\n<svg></svg>')).toBe('<svg></svg>')
    expect(html(twelve, { identityQrSvg: '<div>no</div>' })).not.toContain('<div>no</div>')
  })

  it('reads right to left in Arabic', () => {
    expect(html(twelve, { lang: 'ar', dir: 'rtl' })).toContain('<html lang="ar" dir="rtl">')
  })
})
