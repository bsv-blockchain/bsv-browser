/**
 * Page translation through Google's translation proxy (translate.goog), which
 * works on both platforms without native code. It sends the page to Google, so
 * it only ever runs when the person picks a language from Menu → Translate page.
 *
 * The proxy host is the site's host with "-" doubled and "." turned into "-",
 * under translate.goog; the language comes in _x_tr_* query parameters.
 */
const SUFFIX = '.translate.goog'

export function isTranslated(url: string): boolean {
  try {
    return new URL(url).host.endsWith(SUFFIX)
  } catch {
    return false
  }
}

export function translatedUrl(url: string, target: string): string {
  const u = new URL(url)
  const host = u.host.replace(/-/g, '--').replace(/\./g, '-')
  const out = new URL(`https://${host}${SUFFIX}${u.pathname}`)
  u.searchParams.forEach((v, k) => out.searchParams.append(k, v))
  out.searchParams.set('_x_tr_sl', 'auto')
  out.searchParams.set('_x_tr_tl', target)
  out.searchParams.set('_x_tr_hl', target)
  out.hash = u.hash
  return out.toString()
}

/** Back from a translate.goog address to the site's own. */
export function originalUrl(url: string): string {
  try {
    const u = new URL(url)
    if (!u.host.endsWith(SUFFIX)) return url
    const encoded = u.host.slice(0, -SUFFIX.length)
    // "--" is a literal dash, a single "-" was a dot
    const host = encoded
      .replace(/--/g, '\u0000')
      .replace(/-/g, '.')
      .replace(/\u0000/g, '-')
    const out = new URL(`https://${host}${u.pathname}`)
    u.searchParams.forEach((v, k) => {
      if (!k.startsWith('_x_tr_')) out.searchParams.append(k, v)
    })
    out.hash = u.hash
    return out.toString()
  } catch {
    return url
  }
}
