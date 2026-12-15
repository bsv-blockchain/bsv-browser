/**
 * Signatures by a device's own messaging key, on everything one device tells another (deviceTransport.ts,
 * lobby.ts) and on its certificate (device.ts, proof it holds the key).
 *
 * The MessageBox server says who sent a message, but a server could lie, or hand back an old one.
 * So each note names where it was going, when, and a random nonce, and is signed by the sending
 * device; receivers check the signature against the device's certified key, refuse what's too old,
 * and remember nonces they've seen.
 */
import { Hash, PrivateKey, PublicKey, Random, Signature, Utils } from '@bsv/sdk'

export const sha256Hex = (text: string): string => Utils.toHex(Hash.sha256(Utils.toArray(text, 'utf8')))
export const newNonce = (): string => Utils.toHex(Random(16))

const message = (parts: string[]): number[] => Utils.toArray(parts.map(p => `${p.length}:${p}`).join('|'), 'utf8')

export function signParts (key: PrivateKey, parts: string[]): string {
  return key.sign(message(parts)).toDER('hex') as string
}

export function verifyParts (deviceKey: string, parts: string[], sig: unknown): boolean {
  if (typeof sig !== 'string' || !/^[0-9a-f]{16,200}$/i.test(sig)) return false
  try {
    return PublicKey.fromString(deviceKey).verify(message(parts), Signature.fromDER(sig, 'hex'))
  } catch {
    return false
  }
}

/** Notes older than this, or this far in the future, are refused. */
export const NOTE_MAX_AGE_MS = 30 * 86_400_000
export const NOTE_MAX_SKEW_MS = 10 * 60_000
export const freshTime = (ts: unknown, now: number): ts is number =>
  typeof ts === 'number' && Number.isSafeInteger(ts) && ts > now - NOTE_MAX_AGE_MS && ts < now + NOTE_MAX_SKEW_MS
