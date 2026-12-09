/**
 * Desktop's settings-and-notes, made into this phone's settings bundle (the toolbox's
 * core/backup/settingsBackup.ts SettingsBundle, which applySettings merges in: never wiping, the
 * phone's own choice winning where both have one).
 *
 * What comes across, per profile, from BSV Desktop's local-data bundle (its
 * src/lib/services/localData/registry.ts items):
 * - notes on payments (`notes`, per network) → txNotes
 * - blocked apps (`blockedApps`) → blockedApps
 * - Hide balance (`display`, key `hideBalance`) → hideBalance
 * - the profile's colour (`walletLook`, slot `color`) → profileColor
 * Everything else in it stays on the computer for now. Pure, for tests.
 */

const TXID = /^[0-9a-f]{64}$/i
const COLORS = ['blue', 'teal', 'green', 'amber', 'orange', 'red', 'pink', 'purple']

export interface PhoneSettingsBundle {
  v: 1
  savedAt: number
  txNotes?: Record<string, string>
  blockedApps?: Array<{ origin: string, blockedAt: number }>
  hideBalance?: boolean
  profileColor?: string
}

type DesktopBundle = { createdAt?: unknown, items?: Record<string, Record<string, string>> }

function json (raw: string | undefined): unknown {
  if (!raw) return undefined
  try { return JSON.parse(raw) } catch { return undefined }
}

/** The bundle for one profile (`index`) on `chain`, or undefined when there's nothing to bring. */
export function phoneSettingsFromDesktop (local: unknown, index: number, chain: string): PhoneSettingsBundle | undefined {
  const all = (local as { format?: unknown, profiles?: Record<string, DesktopBundle> } | null)
  if (!all || all.format !== 'bsv-copy-local' || typeof all.profiles !== 'object' || !all.profiles) return undefined
  const desktop = all.profiles[String(index)]
  const items = desktop?.items
  if (!items || typeof items !== 'object') return undefined
  const out: PhoneSettingsBundle = { v: 1, savedAt: Number.isFinite(desktop.createdAt) ? Number(desktop.createdAt) : Date.now() }

  const notes = json(items.notes?.[chain])
  if (notes && typeof notes === 'object' && !Array.isArray(notes)) {
    const txNotes: Record<string, string> = {}
    for (const [txid, note] of Object.entries(notes as Record<string, unknown>)) {
      if (TXID.test(txid) && typeof note === 'string' && note.trim()) txNotes[txid.toLowerCase()] = note.trim().slice(0, 500)
    }
    if (Object.keys(txNotes).length) out.txNotes = txNotes
  }

  const blocked = json(items.blockedApps?.[''])
  const apps = (blocked as { apps?: unknown } | undefined)?.apps
  if (Array.isArray(apps)) {
    const list = apps.filter((a): a is { origin: string, blockedAt: number } => typeof a?.origin === 'string' && a.origin.length <= 255 && Number.isFinite(a?.blockedAt))
      .map(a => ({ origin: a.origin, blockedAt: a.blockedAt }))
    if (list.length) out.blockedApps = list
  }

  if (items.display?.hideBalance === '1') out.hideBalance = true
  const color = items.walletLook?.color
  if (color && COLORS.includes(color)) out.profileColor = color

  return Object.keys(out).length > 2 ? out : undefined
}
