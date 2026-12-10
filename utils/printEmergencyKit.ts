/**
 * Printing the emergency kit (desktop's components/EmergencyKit/useEmergencyKit.tsx): the page from
 * emergencyKit.ts, in the reader's language, through the system print sheet (where "Save to Files"
 * / "Save as PDF" keeps a copy). The phrase is only in the page handed to the print sheet: it is
 * not logged, and the document title (a saved PDF's name) never contains it.
 */
import QRCode from 'qrcode'
import i18n from '@/context/i18n/browserTranslations'
import { emergencyKitHtml, type KitLabels } from '@/utils/emergencyKit'

/** expo-print is required lazily, as the toolbox's printRecoveryShares does (its ESM entry). */
function loadExpoPrint(): typeof import('expo-print') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-print') as typeof import('expo-print')
}

/** The kit's labels in the reader's language. */
export function kitLabels(t: (key: string, options?: Record<string, unknown>) => string, created: string): KitLabels {
  return {
    documentTitle: t('sec_kit_doc_title'),
    title: t('sec_kit_title'),
    subtitle: t('sec_kit_subtitle_phrase'),
    created: t('sec_kit_created', { date: created }),
    walletName: t('sec_kit_wallet_name'),
    identityKey: t('sec_kit_identity_key'),
    identityHint: t('sec_kit_identity_hint'),
    identityQr: t('sec_kit_identity_qr'),
    secretHeading: t('sec_kit_phrase_heading'),
    secretHint: t('sec_kit_phrase_hint'),
    restoreHeading: t('sec_kit_restore_heading'),
    restoreBody: t('sec_kit_restore_phrase'),
    whereHeading: t('sec_kit_where_heading'),
    whereTips: [t('sec_kit_where_safe'), t('sec_kit_where_trusted'), t('sec_kit_where_digital')],
    storeTitle: t('sec_kit_store_title'),
    storeBody: t('sec_kit_store_body_phrase')
  }
}

/** Opens the print sheet with the kit. Resolves when the sheet closes; rejects when it can't open. */
export async function printEmergencyKit({
  phrase,
  identityKey,
  walletName
}: {
  phrase: string
  identityKey: string
  walletName: string
}): Promise<void> {
  const lang = i18n.language || 'en'
  let created: string
  try {
    created = new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date())
  } catch {
    created = new Date().toDateString()
  }
  const identityQrSvg = identityKey
    ? await QRCode.toString(identityKey, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', width: 192 })
    : ''
  const t = (key: string, options?: Record<string, unknown>) => String(i18n.t(key, options))
  const html = emergencyKitHtml({
    lang,
    dir: i18n.dir?.(lang) === 'rtl' ? 'rtl' : 'ltr',
    labels: kitLabels(t, created),
    walletName,
    identityKey,
    identityQrSvg,
    phrase
  })
  await loadExpoPrint().printAsync({ html })
}
