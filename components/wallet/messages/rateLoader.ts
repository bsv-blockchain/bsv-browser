/**
 * The rate a fiat amount in a chat command is converted at (BRC-218 section 3: never a stale or
 * undisclosed rate). The app's displayed rate may be a built-in fallback until the real one loads, so
 * this does not use it: it asks for the live BSV price now, falls back to the last one only if it is
 * recent, and for a currency other than USD needs a fresh dollar cross rate too. Nothing usable means
 * `undefined`, and the command is refused (the person can use sats, or try again).
 * Dependencies are passed in so the logic is tested without a network (__tests__/messagesCommands.test.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { CACHE_KEY, getExchangeRate } from '@bsv/expo-wallet-toolbox/core/services/exchangeRate'
import { FX_CACHE_KEY, FX_TTL_MS, loadUsdFxRates } from '@bsv/expo-wallet-toolbox/core/services/usdFxRates'

const SATS_PER_BSV = 100_000_000
/** How old the last BSV price may be when the live one can't be had. */
export const MAX_BSV_AGE_MS = 60 * 60 * 1000

export interface RateDeps {
  /** the live BSV price in USD, or undefined when it can't be fetched now */
  liveUsdPerBsv: () => Promise<number | undefined>
  /** the last BSV price that was fetched (never the built-in fallback), with when */
  cachedUsdPerBsv: () => Promise<{ usdPerBsv: number; at: number } | undefined>
  /** the dollar cross rates as last fetched (never the built-in snapshot), with when; fetches again when it is old */
  usdCross: () => Promise<{ rates: Record<string, number>; at: number } | undefined>
  now: () => number
}

/** Satoshis in one unit of `currency`, from rates that are live or recent; undefined otherwise. */
export async function loadSatsPerUnit(currency: string, deps: RateDeps): Promise<number | undefined> {
  let usdPerBsv = await deps.liveUsdPerBsv().catch(() => undefined)
  if (!(usdPerBsv && usdPerBsv > 0)) {
    const cached = await deps.cachedUsdPerBsv().catch(() => undefined)
    usdPerBsv = cached && deps.now() - cached.at <= MAX_BSV_AGE_MS && cached.usdPerBsv > 0 ? cached.usdPerBsv : undefined
  }
  if (!usdPerBsv) return undefined
  const satsPerUsd = SATS_PER_BSV / usdPerBsv
  if (currency === 'USD') return satsPerUsd
  const cross = await deps.usdCross().catch(() => undefined)
  const perUsd = cross && deps.now() - cross.at < FX_TTL_MS && cross.rates && typeof cross.rates === 'object' ? cross.rates[currency] : undefined
  return perUsd && perUsd > 0 ? satsPerUsd / perUsd : undefined
}

const readStamp = (raw: string | null): { json: Record<string, unknown>; at: number } | undefined => {
  if (!raw) return undefined
  try {
    const json = JSON.parse(raw) as Record<string, unknown>
    const at = Date.parse(String(json.timestamp))
    return Number.isFinite(at) ? { json, at } : undefined
  } catch {
    return undefined
  }
}

/** The real sources: the toolbox's price fetch and caches. */
export const appRateDeps: RateDeps = {
  liveUsdPerBsv: async () => (await (await getExchangeRate()).refreshed) ?? undefined,
  cachedUsdPerBsv: async () => {
    const s = readStamp(await AsyncStorage.getItem(CACHE_KEY))
    const usdPerBsv = Number(s?.json.usdPerBsv)
    return s && usdPerBsv > 0 ? { usdPerBsv, at: s.at } : undefined
  },
  usdCross: async () => {
    const read = async () => {
      const s = readStamp(await AsyncStorage.getItem(FX_CACHE_KEY))
      return s ? { rates: s.json.rates as Record<string, number>, at: s.at } : undefined
    }
    const have = await read()
    if (have && Date.now() - have.at < FX_TTL_MS) return have
    await loadUsdFxRates() // fetches again and saves when the cache is old
    return read()
  },
  now: () => Date.now()
}
