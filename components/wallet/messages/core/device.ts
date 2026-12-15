/**
 * Linked devices: each device that runs Messages for a wallet profile is its own chat member,
 * with its own messaging key, and the wallet vouches that it belongs to the profile.
 *
 * - The device key is random, made on this device and kept in the encrypted store (kv.ts). The
 *   chat library uses it as this member's identity; it never signs anything outside Messages.
 * - The certificate: the wallet (the profile's identity key, W) signs "device key D, label,
 *   created at" with a protocol only Messages uses, for anyone to check. Every message this
 *   device sends carries its descriptor (deviceTransport.ts), and receivers accept it only when
 *   the certificate checks out and W is who the MessageBox server says sent it.
 * - People are shown by W: one entry per person, with how many devices they use.
 * - Each device has its own inbox on the MessageBox server, under W (`inboxFor`), so devices
 *   never take each other's messages.
 */
import { PrivateKey, ProtoWallet, Utils } from '@bsv/sdk'
import type { Kv } from './kv'
import { getJson, setJson, utf8 } from './kv'
import { signParts, verifyParts } from './seal'

/** An admin protocol: only the wallet app itself may use it (no other app can mint a device). */
export const DEVICE_PROTOCOL: [2, string] = [2, 'admin bsv browser messages device']
export const DEVICE_KEY_ID = 'device v1'
/** The inbox every device of a person reads (and none removes): requests, device news. */
export const LOBBY_BOX = 'bsv.messages.lobby'

export interface DeviceDescriptor {
  v: 1
  /** this device's messaging key (the chat library's identity), hex */
  d: string
  /** the wallet profile's identity key it belongs to, hex */
  w: string
  /** "Mac", "iPhone", … shown to the person who owns it */
  label: string
  /** ISO time the certificate was made */
  at: string
  /** the wallet's signature over the fields above (hex, DER) */
  sig: string
  /** the device key's own signature over the same fields: proof it holds the key (hex, DER) */
  pop: string
  /**
   * What runs this device, as the device itself says: 'agent' for an AI agent (absent: a person's
   * app). Not part of the certificate, so older apps verify it as before; a hint for showing an
   * Agent badge, never a reason to trust anything.
   */
  kind?: 'agent'
}

/** The device key's proof of possession, over the certificate's fields. */
export const proofOfPossession = (key: PrivateKey, w: string, label: string, at: string): string =>
  signParts(key, ['bsv-browser/messages/device-pop/v1', key.toPublicKey().toString(), w, label, at])

const SAFE_TEXT = /^[^\u0000-\u001f\u007f]*$/

/** The MessageBox inbox of one device: under its owner's identity, named after the device. */
export const inboxFor = (deviceKey: string): string => `bsv.messages.${deviceKey.slice(2, 26)}`

const certData = (d: string, w: string, label: string, at: string): number[] =>
  Array.from(utf8(`bsv-browser/messages/device/v1\n${d}\n${w}\n${label}\n${at}`))

export interface SigningWallet {
  getPublicKey: (args: { identityKey: true }, originator?: string) => Promise<{ publicKey: string }>
  createSignature: (args: { protocolID: [0 | 1 | 2, string]; keyID: string; counterparty: string; data: number[] }, originator?: string) => Promise<{ signature: number[] }>
}

/** This device's key and certificate, made once per profile and kept. */
export async function loadOrCreateDevice (kv: Kv, wallet: SigningWallet, label: string, originator?: string, now: () => Date = () => new Date()): Promise<{ key: PrivateKey; descriptor: DeviceDescriptor }> {
  const saved = await getJson<{ key: string; descriptor: DeviceDescriptor }>(kv, 'device')
  const { publicKey: w } = await wallet.getPublicKey({ identityKey: true }, originator)
  if (saved && saved.descriptor.w === w && saved.descriptor.pop) return { key: PrivateKey.fromHex(saved.key), descriptor: saved.descriptor }
  const key = PrivateKey.fromRandom()
  const d = key.toPublicKey().toString()
  const at = now().toISOString()
  label = label.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60)
  const { signature } = await wallet.createSignature({ protocolID: DEVICE_PROTOCOL, keyID: DEVICE_KEY_ID, counterparty: 'anyone', data: certData(d, w, label, at) }, originator)
  const descriptor: DeviceDescriptor = { v: 1, d, w, label, at, sig: Utils.toHex(signature), pop: proofOfPossession(key, w, label, at) }
  await setJson(kv, 'device', { key: key.toHex(), descriptor })
  return { key, descriptor }
}

/**
 * The wallet's certificate for a device key made elsewhere (a device joining over a copy link).
 * The joining device proves it holds the key (`pop`); without that, nothing is signed.
 */
export async function signDescriptor (wallet: SigningWallet, d: string, label: string, at: string, pop: string, originator?: string): Promise<DeviceDescriptor> {
  const { publicKey: w } = await wallet.getPublicKey({ identityKey: true }, originator)
  if (typeof label !== 'string' || label.length > 60 || !SAFE_TEXT.test(label) || typeof at !== 'string' || at.length > 40 || !SAFE_TEXT.test(at)) throw new Error('bad device certificate request')
  if (!verifyParts(d, ['bsv-browser/messages/device-pop/v1', d, w, label, at], pop)) throw new Error('the joining device did not prove its key')
  const { signature } = await wallet.createSignature({ protocolID: DEVICE_PROTOCOL, keyID: DEVICE_KEY_ID, counterparty: 'anyone', data: certData(d, w, label, at) }, originator)
  return { v: 1, d, w, label, at, sig: Utils.toHex(signature), pop }
}

const anyone = new ProtoWallet('anyone')

/** True when the wallet `descriptor.w` really vouched for this device (and the fields are well formed). */
export async function verifyDescriptor (descriptor: unknown): Promise<boolean> {
  const x = descriptor as DeviceDescriptor
  if (!x || x.v !== 1 || typeof x.d !== 'string' || typeof x.w !== 'string' || typeof x.label !== 'string' || typeof x.at !== 'string' || typeof x.sig !== 'string') return false
  if (!/^0[23][0-9a-f]{64}$/i.test(x.d) || !/^0[23][0-9a-f]{64}$/i.test(x.w) || x.label.length > 60 || x.at.length > 40 || !SAFE_TEXT.test(x.label) || !SAFE_TEXT.test(x.at) || !/^[0-9a-f]{16,200}$/i.test(x.sig)) return false
  if (!verifyParts(x.d, ['bsv-browser/messages/device-pop/v1', x.d, x.w, x.label, x.at], x.pop)) return false
  try {
    const { valid } = await anyone.verifySignature({ protocolID: DEVICE_PROTOCOL, keyID: DEVICE_KEY_ID, counterparty: x.w, data: certData(x.d, x.w, x.label, x.at), signature: Utils.toArray(x.sig, 'hex') })
    return valid
  } catch {
    return false
  }
}

/**
 * The devices this device has seen, by device key: who they belong to and what they're called.
 * Filled from verified descriptors only.
 */
export class DeviceDirectory {
  private cache = new Map<string, DeviceDescriptor>()
  /** by owner, kept with the cache: `devicesOf` runs for every face on screen, on every snapshot */
  private byOwner = new Map<string, DeviceDescriptor[]>()
  private loaded = false
  constructor (private readonly kv: Kv) {}

  async load (): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    for (const key of await this.kv.keys('dir/')) {
      const entry = await getJson<DeviceDescriptor>(this.kv, key)
      if (entry) this.put(entry)
    }
  }

  get (deviceKey: string): DeviceDescriptor | undefined { return this.cache.get(deviceKey) }
  all (): DeviceDescriptor[] { return [...this.cache.values()] }
  /** Shared: don't change the list returned. */
  devicesOf (owner: string): DeviceDescriptor[] { return this.byOwner.get(owner) ?? NO_DEVICES }

  /**
   * Adds a descriptor after checking it; false when it doesn't check out. A device key belongs to
   * the first owner seen with it (it proved the key, so another owner can't claim it later).
   * `fromItself`: it came with a note that device signed. `kind` isn't certified, so a copy someone
   * else relays never sets or changes it, and only the certified fields are kept.
   */
  async learn (descriptor: unknown, fromItself = false): Promise<boolean> {
    const x = descriptor as DeviceDescriptor
    const known = this.cache.get(x?.d)
    if (known && known.sig === x.sig) {
      if (fromItself && (known.kind === 'agent') !== (x.kind === 'agent')) await this.keep({ ...known, kind: x.kind === 'agent' ? 'agent' : undefined })
      return true
    }
    if (known && known.w !== x?.w) return false
    if (!(await verifyDescriptor(descriptor))) return false
    await this.keep({ v: 1, d: x.d, w: x.w, label: x.label, at: x.at, sig: x.sig, pop: x.pop, kind: fromItself && x.kind === 'agent' ? 'agent' : undefined })
    return true
  }

  private async keep (entry: DeviceDescriptor) {
    if (!entry.kind) delete entry.kind
    this.put(entry)
    await setJson(this.kv, `dir/${entry.d}`, entry)
  }

  /** Into the cache and the owner's list (in place when known, so the order stays as first seen). */
  private put (entry: DeviceDescriptor) {
    this.cache.set(entry.d, entry)
    const list = this.byOwner.get(entry.w) ?? []
    const at = list.findIndex(d => d.d === entry.d)
    this.byOwner.set(entry.w, at < 0 ? [...list, entry] : list.map((d, i) => (i === at ? entry : d)))
  }
}

const NO_DEVICES: DeviceDescriptor[] = []
