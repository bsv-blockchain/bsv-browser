/**
 * What the home-screen widget may know: the balance as text, the profile's name and colour,
 * and the words it draws, in the app's language. Written to the App Group (iOS) or
 * SharedPreferences (Android) by modules/widget-bridge; the widget reads nothing else.
 *
 * Never a key, an identifier, a payment link or any activity. While the balance is hidden or
 * the app is locked, the figures are left out altogether rather than masked, so the shared
 * file never holds them. Pure: tested in __tests__/widgetSnapshot.test.ts.
 */
import { formatAmount, isFiatCurrency, type UsdToFiat } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'

export const WIDGET_SNAPSHOT_VERSION = 1

/** What the widget shows in place of the balance. */
export type WidgetState = 'balance' | 'hidden' | 'locked' | 'empty'

export interface WidgetLabels {
  balance: string
  pay: string
  getPaid: string
  scan: string
  locked: string
  lockedHint: string
  hidden: string
  empty: string
}

export interface WidgetSnapshot {
  v: number
  state: WidgetState
  /** null unless state is 'balance' */
  balanceSats: number | null
  /** the figure as the balance card shows it, in the chosen currency ("12,345 sats", "$4.20") */
  balanceText: string | null
  /** the other unit ("≈ $4.20"), when there is a rate */
  secondaryText: string | null
  /** the money value alone, when there is a rate */
  fiatText: string | null
  profileName: string
  /** #RRGGBB */
  profileColor: string
  /** "Testnet" and the like; null on mainnet */
  networkLabel: string | null
  hidden: boolean
  locked: boolean
  /** ms since the epoch */
  updatedAt: number
  labels: WidgetLabels
}

export interface WidgetSnapshotInput {
  balance: number | null
  /** the display currency setting: 'BSV' or a fiat code */
  currency: string
  satoshisPerUSD: number
  usdToFiat?: UsdToFiat
  hidden: boolean
  locked: boolean
  profileName: string
  profileColor: string
  networkLabel?: string | null
  labels: WidgetLabels
  now?: number
}

const MAX_TEXT = 48
const clip = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text)
const HEX = /^#[0-9a-f]{6}$/i

export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const { balance, currency, satoshisPerUSD, usdToFiat = {}, hidden, locked } = input
  const known = typeof balance === 'number' && Number.isSafeInteger(balance)
  const state: WidgetState = locked ? 'locked' : !known ? 'empty' : hidden ? 'hidden' : 'balance'
  const show = state === 'balance' && known

  let balanceText: string | null = null
  let secondaryText: string | null = null
  let fiatText: string | null = null
  if (show) {
    const opts = { abbreviate: true, usdToFiat }
    const hasRate = satoshisPerUSD > 0
    const shown = isFiatCurrency(currency) && !hasRate ? 'BSV' : currency
    balanceText = formatAmount(balance, shown, satoshisPerUSD, opts)
    // The other unit, as the balance card's line under the figure.
    const other = isFiatCurrency(shown) ? 'BSV' : isFiatCurrency(currency) ? currency : 'USD'
    if (other === 'BSV' || hasRate) secondaryText = `≈ ${formatAmount(balance, other, satoshisPerUSD, opts)}`
    const fiat = isFiatCurrency(currency) ? currency : 'USD'
    if (hasRate) fiatText = formatAmount(balance, fiat, satoshisPerUSD, opts)
  }

  return {
    v: WIDGET_SNAPSHOT_VERSION,
    state,
    balanceSats: show ? balance : null,
    balanceText,
    secondaryText,
    fiatText,
    profileName: clip(input.profileName.trim()),
    profileColor: HEX.test(input.profileColor) ? input.profileColor.toUpperCase() : '#808080',
    networkLabel: input.networkLabel ? clip(input.networkLabel) : null,
    hidden,
    locked,
    updatedAt: input.now ?? Date.now(),
    labels: input.labels
  }
}

/** Whether two snapshots draw the same widget (updatedAt aside), so an unchanged one isn't rewritten. */
export function sameWidget(a: WidgetSnapshot | null, b: WidgetSnapshot): boolean {
  if (!a) return false
  const { updatedAt: _a, ...restA } = a
  const { updatedAt: _b, ...restB } = b
  return JSON.stringify(restA) === JSON.stringify(restB)
}
