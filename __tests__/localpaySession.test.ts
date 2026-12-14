import QRCode from 'qrcode'
import {
  mintSession,
  encodeSession,
  decodeSession,
  instanceName,
  CAP_AWDL,
  CAP_NEARBY,
  SESSION_VERSION,
  CAP_BLE,
  CAP_BLE_SCAN,
  HINT_ONLINE,
  HINT_ONLINE_KNOWN,
  HINT_NET,
  HINT_WIFI,
  HINT_BT,
  HINT_NFC,
  RUNG_MASK,
  isRequestableUnits,
  sessionNetworkMismatch,
  type SessionAsset
} from '@bsv/expo-wallet-toolbox/core/localpay/session'
import { CodecError } from '@bsv/expo-wallet-toolbox/core/localpay/codec'

const args = {
  identityKey: '02'.padEnd(66, 'b'),
  amount: 5000,
  derivationPrefix: 'cHJlZml4',
  derivationSuffix: 'c3VmZml4',
  supportsAwdl: true
}

// Helper to encode a custom JSON envelope as a QR string
function encodeCustomQR(payload: Record<string, unknown>): string {
  const body = JSON.stringify(payload)
  let s = ''
  const encoded = new TextEncoder().encode(body)
  for (const byte of encoded) s += String.fromCharCode(byte)
  const b64url = globalThis.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return 'bsvpay1:' + b64url
}

// Reverse of encodeCustomQR: unwrap a QR string back to its JSON envelope so a
// test can tamper with one field and re-encode.
function decodeQR(qr: string): Record<string, unknown> {
  const b64 = qr.slice('bsvpay1:'.length).replace(/-/g, '+').replace(/_/g, '/')
  const bin = globalThis.atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return JSON.parse(bin)
}

describe('localpay session', () => {
  it('is version 2', () => {
    expect(SESSION_VERSION).toBe(2)
    expect(decodeQR(encodeSession(mintSession(args))).v).toBe(2)
  })

  it('mints 16-byte sessionId and 32-byte psk', () => {
    const s = mintSession(args)
    expect(s.sessionId.length).toBe(16)
    expect(s.psk.length).toBe(32)
    expect(s.version).toBe(SESSION_VERSION)
  })

  it('sets the AWDL capability bit', () => {
    expect(mintSession(args).caps & CAP_AWDL).toBe(CAP_AWDL)
    expect(mintSession({ ...args, supportsAwdl: false }).caps & CAP_AWDL).toBe(0)
  })

  // ── Capability word layout (spec §4) ──
  //
  // Low byte: rungs the payee is LISTENING ON right now; the payer's ladder
  // reads only these. High bits: device hints for copy and future rungs. A
  // clear bit means "false or unknown"; only ONLINE gets a companion KNOWN bit
  // because it is the one probe that can time out.

  it('defines the rung and hint bits from spec §4', () => {
    expect(CAP_AWDL).toBe(0x01)
    expect(CAP_NEARBY).toBe(0x02)
    expect(CAP_BLE).toBe(0x04)
    expect(HINT_ONLINE).toBe(0x0100)
    expect(HINT_ONLINE_KNOWN).toBe(0x0200)
    expect(HINT_NET).toBe(0x0400)
    expect(HINT_WIFI).toBe(0x0800)
    expect(HINT_BT).toBe(0x1000)
    expect(HINT_NFC).toBe(0x2000)
    expect(RUNG_MASK).toBe(0x00ff)
    // Every hint lives above the rung byte; no hint can be mistaken for a rung.
    for (const hint of [HINT_ONLINE, HINT_ONLINE_KNOWN, HINT_NET, HINT_WIFI, HINT_BT, HINT_NFC]) {
      expect(hint & RUNG_MASK).toBe(0)
    }
  })

  it('sets the BLE capability bit only when advertised', () => {
    expect(mintSession({ ...args, supportsBle: true }).caps & CAP_BLE).toBe(CAP_BLE)
    expect(mintSession({ ...args, supportsBle: false }).caps & CAP_BLE).toBe(0)
    // Omitted means not advertised: the existing caller in NearbyFlow does not
    // pass it yet and must keep minting exactly what it mints today.
    expect(mintSession(args).caps & CAP_BLE).toBe(0)
    // The BLE rung does not disturb the other rungs.
    expect(mintSession({ ...args, supportsBle: true }).caps & CAP_AWDL).toBe(CAP_AWDL)
  })

  it('mints the BLE scan bit only alongside the BLE rung bit', () => {
    expect(CAP_BLE_SCAN).toBe(0x08)
    expect(mintSession({ ...args, supportsBle: true, supportsBleScan: true }).caps & CAP_BLE_SCAN).toBe(CAP_BLE_SCAN)
    expect(mintSession({ ...args, supportsBle: true, supportsBleScan: false }).caps & CAP_BLE_SCAN).toBe(0)
    expect(mintSession({ ...args, supportsBle: true }).caps & CAP_BLE_SCAN).toBe(0)
    // A scanner with no advertiser behind it would strand iOS payers: refused at the mint.
    expect(mintSession({ ...args, supportsBle: false, supportsBleScan: true }).caps & (CAP_BLE | CAP_BLE_SCAN)).toBe(0)
  })

  it('round-trips the scan bit through the QR text', () => {
    const s = mintSession({ ...args, supportsBle: true, supportsBleScan: true })
    expect(decodeSession(encodeSession(s)).caps & CAP_BLE_SCAN).toBe(CAP_BLE_SCAN)
  })

  it('masks hints to the non-rung bits and ORs them into caps', () => {
    // A caller that smuggles a rung bit inside `hints` must not be able to
    // advertise a listener it never started: rungs come from supports* only.
    const hints = HINT_ONLINE | HINT_BT | CAP_AWDL
    const withAwdl = mintSession({ ...args, supportsAwdl: true, hints })
    expect(withAwdl.caps & HINT_ONLINE).toBe(HINT_ONLINE)
    expect(withAwdl.caps & HINT_BT).toBe(HINT_BT)
    expect(withAwdl.caps & CAP_AWDL).toBe(CAP_AWDL)
    expect(withAwdl.caps & HINT_NET).toBe(0)
    const withoutAwdl = mintSession({ ...args, supportsAwdl: false, hints })
    expect(withoutAwdl.caps & HINT_ONLINE).toBe(HINT_ONLINE)
    expect(withoutAwdl.caps & HINT_BT).toBe(HINT_BT)
    expect(withoutAwdl.caps & CAP_AWDL).toBe(0)
    expect(withoutAwdl.caps & RUNG_MASK).toBe(0)
    // No hints at all is the same word as today.
    expect(mintSession(args).caps).toBe(CAP_AWDL)
    expect(mintSession({ ...args, hints: 0 }).caps).toBe(CAP_AWDL)
  })

  it('round-trips every defined bit through the QR', () => {
    const s = mintSession({
      ...args,
      supportsAwdl: true,
      supportsNearby: true,
      supportsBle: true,
      hints: HINT_ONLINE | HINT_ONLINE_KNOWN | HINT_NET | HINT_WIFI | HINT_BT | HINT_NFC
    })
    expect(s.caps).toBe(0x3f07)
    // decodeSession is untouched by this change: `c` was already "any number",
    // so the new bits survive the wire with no decoder work (spec §4).
    const back = decodeSession(encodeSession(s))
    expect(back.caps).toBe(s.caps)
    expect(back.caps & RUNG_MASK).toBe(CAP_AWDL | CAP_NEARBY | CAP_BLE)
    expect(back.caps & ~RUNG_MASK).toBe(0x3f00)
  })

  it('mints distinct sessions', () => {
    const a = mintSession(args)
    const b = mintSession(args)
    expect(Buffer.from(a.sessionId)).not.toEqual(Buffer.from(b.sessionId))
    expect(Buffer.from(a.psk)).not.toEqual(Buffer.from(b.psk))
  })

  it('round-trips through the QR encoding', () => {
    const s = mintSession(args)
    expect(decodeSession(encodeSession(s))).toEqual(s)
  })

  it('stays small enough for one static QR', () => {
    // A real createNonce is base64 of 48 bytes (16 random ‖ 32-byte HMAC) =
    // 64 chars; the short fixture nonces above understate the QR by ~150
    // chars. Mint what the payee actually mints: two 64-char nonces, an OS
    // hint, an amount, and every hint bit lit (`c` = 0x3f01, 5 JSON chars).
    const nonce = () => Buffer.alloc(48, 7).toString('base64')
    expect(nonce().length).toBe(64)
    const s = mintSession({
      ...args,
      derivationPrefix: nonce(),
      derivationSuffix: nonce(),
      os: 'ios',
      hints: 0x3f00
    })
    expect(s.caps).toBe(0x3f01)
    const text = encodeSession(s)
    // Measured 446 chars (spec §4 cites 428-450 for open/amount requests).
    // base64url of fixed-length random bytes has a fixed length, so this is
    // deterministic; the band leaves room for a 1-2 digit amount change.
    expect(text.length).toBeGreaterThanOrEqual(400)
    expect(text.length).toBeLessThanOrEqual(470)
    // The size class that matters is the QR version at error level M: v16-M
    // is what the 288 px session QR renders today and must not regress.
    expect(QRCode.create(text, { errorCorrectionLevel: 'M' }).version).toBeLessThanOrEqual(16)
  })

  it('rejects malformed QR text', () => {
    expect(() => decodeSession('not-a-session')).toThrow(CodecError)
  })

  it('derives a DNS-SD-safe instance name', () => {
    const n = instanceName(mintSession(args).sessionId)
    expect(n).toMatch(/^bsvpay-[a-z2-7]{26}$/)
    expect(n.length).toBeLessThanOrEqual(63)
  })

  it('derives the same instance name on both sides', () => {
    const s = mintSession(args)
    expect(instanceName(decodeSession(encodeSession(s)).sessionId)).toBe(instanceName(s.sessionId))
  })

  it('rejects missing sessionId encoding (s)', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      k: 'AAAA',
      i: args.identityKey,
      a: 5000,
      p: 'cHJlZml4',
      x: 'c3VmZml4'
    })
    expect(() => decodeSession(qr)).toThrow(CodecError)
  })

  it('rejects missing psk encoding (k)', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      s: 'AAAA',
      i: args.identityKey,
      a: 5000,
      p: 'cHJlZml4',
      x: 'c3VmZml4'
    })
    expect(() => decodeSession(qr)).toThrow(CodecError)
  })

  it('rejects missing derivationPrefix encoding (p)', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      s: 'AAAA',
      k: 'AAAA',
      i: args.identityKey,
      a: 5000,
      x: 'c3VmZml4'
    })
    expect(() => decodeSession(qr)).toThrow(CodecError)
  })

  it('rejects missing derivationSuffix encoding (x)', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      s: 'AAAA',
      k: 'AAAA',
      i: args.identityKey,
      a: 5000,
      p: 'cHJlZml4'
    })
    expect(() => decodeSession(qr)).toThrow(CodecError)
  })

  // The amount drives both the payer's confirm screen and the payee's
  // session-binding check, so anything that is not a whole positive satoshi
  // count must be refused at the door rather than rendered.
  const amountQr = (a: unknown) =>
    encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      s: 'A'.repeat(22), // 16 bytes
      k: 'A'.repeat(43), // 32 bytes
      i: args.identityKey,
      a,
      p: 'cHJlZml4',
      x: 'c3VmZml4'
    })

  it.each([-1, -5000, 0, 0.5, 1234.56, 2 ** 53, 'ten', null])('rejects a non-positive-integer amount %p', a => {
    expect(() => decodeSession(amountQr(a))).toThrow(CodecError)
  })

  it('accepts a valid positive integer amount', () => {
    expect(decodeSession(amountQr(5000)).amount).toBe(5000)
  })

  // ── Open requests: the payee names no figure and the payer chooses ──
  //
  // The distinction that matters is ABSENT vs PRESENT-BUT-BAD. Absent is a
  // legitimate request shape; anything else is a payee asserting a number, and
  // a bad one must be refused rather than degraded into "any amount", which
  // would put a live Send button under a corrupt value.

  it('mints an open session with no amount', () => {
    const s = mintSession({ ...args, amount: undefined })
    expect(s.amount).toBeUndefined()
    expect('amount' in s).toBe(false)
  })

  it('refuses to mint a session with a bad amount', () => {
    expect(() => mintSession({ ...args, amount: 0 })).toThrow(CodecError)
    expect(() => mintSession({ ...args, amount: -1 })).toThrow(CodecError)
    expect(() => mintSession({ ...args, amount: 1.5 })).toThrow(CodecError)
  })

  it('round-trips an open session', () => {
    const s = mintSession({ ...args, amount: undefined })
    const back = decodeSession(encodeSession(s))
    expect(back).toEqual(s)
    expect(back.amount).toBeUndefined()
  })

  it('omits the amount key entirely rather than encoding null', () => {
    const s = mintSession({ ...args, amount: undefined })
    const b64 = encodeSession(s).slice('bsvpay1:'.length).replace(/-/g, '+').replace(/_/g, '/')
    const body = globalThis.atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    expect(body).not.toContain('"a"')
  })

  it('treats an absent amount as an open request', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 0,
      s: 'A'.repeat(22),
      k: 'A'.repeat(43),
      i: args.identityKey,
      p: 'cHJlZml4',
      x: 'c3VmZml4'
    })
    expect(decodeSession(qr).amount).toBeUndefined()
  })

  // An explicit null is a shape encodeSession never produces. Accepting it
  // would widen the payer-chooses path to something no honest peer sends.
  it('rejects an explicit null amount rather than reading it as open', () => {
    expect(() => decodeSession(amountQr(null))).toThrow(CodecError)
  })

  it('keeps an open session small enough for one static QR', () => {
    expect(encodeSession(mintSession({ ...args, amount: undefined })).length).toBeLessThan(300)
  })

  it('rejects non-numeric caps', () => {
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: 'not-a-number',
      s: 'AAAA',
      k: 'AAAA',
      i: args.identityKey,
      a: 5000,
      p: 'cHJlZml4',
      x: 'c3VmZml4'
    })
    expect(() => decodeSession(qr)).toThrow(CodecError)
  })

  // ── CAP_NEARBY and the advisory OS field ──

  it('mints CAP_NEARBY and the OS field, and round-trips them', () => {
    const s = mintSession({ ...args, supportsAwdl: false, supportsNearby: true, os: 'android' })
    expect(s.caps & CAP_NEARBY).toBe(CAP_NEARBY)
    expect(s.caps & CAP_AWDL).toBe(0)
    const decoded = decodeSession(encodeSession(s))
    expect(decoded.caps).toBe(s.caps)
    expect(decoded.os).toBe('android')
  })

  it('omits the OS field when unknown and tolerates junk in it', () => {
    const s = mintSession(args)
    expect(encodeSession(s)).not.toContain('"o"')
    // A future build may send values this one does not know: they read as absent.
    const body = decodeQR(encodeSession({ ...s, os: 'ios' }))
    body.o = 'z'
    const tampered = encodeCustomQR(body)
    expect(decodeSession(tampered).os).toBeUndefined()
  })

  it('a payload with unknown extra keys and unknown cap bits still decodes', () => {
    const s = mintSession(args)
    const body = decodeQR(encodeSession(s))
    body.c = 0xff // future caps
    body.future = 'ignored'
    const wire = encodeCustomQR(body)
    const decoded = decodeSession(wire)
    expect(decoded.caps & CAP_AWDL).toBe(CAP_AWDL)
  })
})

// ── Session asset block (token requests) ──

const ASSET = 'cd'.repeat(32) + '_0'

const baseMintArgs = () => ({
  identityKey: '02'.padEnd(66, 'd'),
  derivationPrefix: 'cA',
  derivationSuffix: 'cw',
  supportsAwdl: true
})

const bytesToB64url = (b: Uint8Array) => {
  let s = ''
  for (const byte of b) s += String.fromCharCode(byte)
  return globalThis.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const b64urlToBytes = (s: string) => {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(globalThis.atob(pad + '='.repeat((4 - (pad.length % 4)) % 4)), c => c.charCodeAt(0))
}

const asset = (): SessionAsset => ({
  id: 'ab'.repeat(32) + '_0',
  label: 'Example Dollar',
  ticker: 'EXD',
  decimals: 2
})

const rawBody = (qr: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(b64urlToBytes(qr.slice('bsvpay1:'.length))))
const reencode = (raw: Record<string, unknown>) =>
  'bsvpay1:' + bytesToB64url(new TextEncoder().encode(JSON.stringify(raw)))

describe('session asset block', () => {
  it('round-trips a token request with units in base units', () => {
    const s = mintSession({ ...baseMintArgs(), units: 12345n, asset: asset() })
    const decoded = decodeSession(encodeSession(s))
    expect(decoded.asset).toEqual(asset())
    expect(decoded.units).toBe(12345n)
    expect(decoded.amount).toBeUndefined()
    expect(decoded.version).toBe(2)
  })

  it('round-trips 18446744073709551615 through a v2 token session', () => {
    const s = mintSession({
      ...baseMintArgs(),
      units: 18446744073709551615n,
      asset: { id: ASSET, ticker: 'TUSD', decimals: 2 }
    })
    const back = decodeSession(encodeSession(s))
    expect(back.units).toBe(18446744073709551615n)
    expect(back.amount).toBeUndefined()
    expect(back.asset).toEqual({ id: ASSET, ticker: 'TUSD', decimals: 2 })
    expect(rawBody(encodeSession(s)).a).toBe('18446744073709551615')
    expect(back).toEqual(s)
  })

  it('round-trips an asset without optional display fields, as an open token request', () => {
    const bare = { id: asset().id }
    const s = mintSession({ ...baseMintArgs(), asset: bare })
    const back = decodeSession(encodeSession(s))
    expect(back.asset).toEqual(bare)
    expect(back.units).toBeUndefined()
    expect('a' in rawBody(encodeSession(s))).toBe(false)
  })

  it('drops the overlay url and key from the asset block', () => {
    const s = mintSession({ ...baseMintArgs(), units: 1n, asset: asset() })
    const t = rawBody(encodeSession(s)).t as Record<string, unknown>
    expect('u' in t).toBe(false)
    expect('k' in t).toBe(false)
    // A newer peer's extra asset keys are ignored, never surfaced.
    const raw = rawBody(encodeSession(s))
    ;(raw.t as Record<string, unknown>).u = 'https://overlay.example'
    expect(decodeSession(reencode(raw)).asset).toEqual(asset())
  })

  it('refuses a v1 session and a numeric token amount', () => {
    const s = mintSession({ ...baseMintArgs(), units: 5n, asset: asset() })
    const v1 = rawBody(encodeSession(s))
    v1.v = 1
    expect(() => decodeSession(reencode(v1))).toThrow(CodecError)
    expect(() => decodeSession(reencode(v1))).toThrow(/unsupported session version 1/)
    const numeric = rawBody(encodeSession(s))
    numeric.a = 5
    expect(() => decodeSession(reencode(numeric))).toThrow(CodecError)
    expect(() => decodeSession(reencode(numeric))).toThrow(/bad token amount/)
  })

  it.each(['0', '01', '+1', '-1', ' 1', '1.5', '1e3', '', '18446744073709551616', null, true])(
    'refuses a non-canonical or out-of-range token amount %p at decode',
    a => {
      const raw = rawBody(encodeSession(mintSession({ ...baseMintArgs(), units: 5n, asset: asset() })))
      raw.a = a
      expect(() => decodeSession(reencode(raw))).toThrow(/bad token amount/)
    }
  )

  it('refuses a decimal-string amount on a BSV session', () => {
    const raw = rawBody(encodeSession(mintSession({ ...baseMintArgs(), amount: 5000 })))
    raw.a = '5000'
    expect(() => decodeSession(reencode(raw))).toThrow(/bad amount/)
  })

  it('mints units for a token request and amount otherwise; never both', () => {
    expect(() => mintSession({ ...baseMintArgs(), amount: 5, units: 5n, asset: asset() })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), amount: 5, units: 5n })).toThrow(CodecError)
    // satoshis on a token request, and units with no asset, are both refused at mint
    expect(() => mintSession({ ...baseMintArgs(), amount: 5, asset: asset() })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), units: 5n })).toThrow(CodecError)
  })

  it('refuses out-of-range units at mint', () => {
    expect(() => mintSession({ ...baseMintArgs(), units: 0n, asset: asset() })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), units: -1n, asset: asset() })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), units: 18446744073709551616n, asset: asset() })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), units: 5 as unknown as bigint, asset: asset() })).toThrow(CodecError)
  })

  it('isRequestableUnits accepts 1..MAX_UINT64 bigints only', () => {
    expect(isRequestableUnits(1n)).toBe(true)
    expect(isRequestableUnits(18446744073709551615n)).toBe(true)
    expect(isRequestableUnits(0n)).toBe(false)
    expect(isRequestableUnits(-1n)).toBe(false)
    expect(isRequestableUnits(18446744073709551616n)).toBe(false)
    expect(isRequestableUnits(1)).toBe(false)
    expect(isRequestableUnits('1')).toBe(false)
  })

  it('omits t entirely for a BSV session', () => {
    const s = mintSession(baseMintArgs())
    expect(decodeSession(encodeSession(s)).asset).toBeUndefined()
    expect('t' in decodeQR(encodeSession(s))).toBe(false)
  })

  it('refuses a malformed asset at decode', () => {
    const s = mintSession({ ...baseMintArgs(), asset: asset() })
    const raw = JSON.parse(new TextDecoder().decode(b64urlToBytes(encodeSession(s).slice('bsvpay1:'.length))))
    raw.t.n = 5
    const forged = 'bsvpay1:' + bytesToB64url(new TextEncoder().encode(JSON.stringify(raw)))
    expect(() => decodeSession(forged)).toThrow(CodecError)
  })

  // XR-043: an extreme decimals value from a session QR reached
  // ui/tokenFormat.ts's formatters unbounded and crashed the confirmation
  // view with `RangeError: Invalid string length`.
  it('XR-043: refuses an out-of-range asset decimals value at decode', () => {
    const s = mintSession({ ...baseMintArgs(), asset: asset() })
    const raw = JSON.parse(new TextDecoder().decode(b64urlToBytes(encodeSession(s).slice('bsvpay1:'.length))))
    raw.t.d = Number.MAX_SAFE_INTEGER
    const forged = 'bsvpay1:' + bytesToB64url(new TextEncoder().encode(JSON.stringify(raw)))
    expect(() => decodeSession(forged)).toThrow(CodecError)
  })

  it('XR-043: 18 decimals still decodes; 19 is refused', () => {
    const eighteen = mintSession({ ...baseMintArgs(), asset: { ...asset(), decimals: 18 } })
    expect(decodeSession(encodeSession(eighteen)).asset?.decimals).toBe(18)

    const raw = JSON.parse(new TextDecoder().decode(b64urlToBytes(encodeSession(eighteen).slice('bsvpay1:'.length))))
    raw.t.d = 19
    const forged = 'bsvpay1:' + bytesToB64url(new TextEncoder().encode(JSON.stringify(raw)))
    expect(() => decodeSession(forged)).toThrow(CodecError)
  })

  // Validated at the mint too, not only at decode (same principle as `amount`
  // above it in this file) — an out-of-range figure minted on THIS device
  // would render on its own screen before any decoder ever saw it.
  it('XR-043: refuses an out-of-range asset decimals value at mint', () => {
    expect(() => mintSession({ ...baseMintArgs(), asset: { ...asset(), decimals: 19 } })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), asset: { ...asset(), decimals: -1 } })).toThrow(CodecError)
    expect(() => mintSession({ ...baseMintArgs(), asset: { ...asset(), decimals: 2.5 } })).toThrow(CodecError)
  })

  // An asset id is `<64 lowercase hex>_0` (IC §0). The dot form is an
  // outpoint, never an id; a non-hex 64-char half is not a txid at all.
  it.each(['z'.repeat(64) + '.0', 'ab'.repeat(32) + '.0', 'AB'.repeat(32) + '_0', 'ab'.repeat(32) + '_1'])(
    'refuses assetId %p at decode',
    id => {
      const raw = rawBody(encodeSession(mintSession({ ...baseMintArgs(), asset: asset() })))
      ;(raw.t as Record<string, unknown>).i = id
      expect(() => decodeSession(reencode(raw))).toThrow(CodecError)
    }
  )

  it('CAP_BLE is allocated and unknown-to-us bits survive decode', () => {
    expect(CAP_BLE).toBe(0x04)
    const s = mintSession(baseMintArgs())
    const raw = JSON.parse(new TextDecoder().decode(b64urlToBytes(encodeSession(s).slice('bsvpay1:'.length))))
    raw.c = (raw.c ?? 0) | CAP_BLE
    const forged = 'bsvpay1:' + bytesToB64url(new TextEncoder().encode(JSON.stringify(raw)))
    expect(decodeSession(forged).caps & CAP_BLE).toBe(CAP_BLE)
  })
})

/**
 * The payee's network (`n`). Without it a testnet code decodes cleanly on a
 * mainnet phone and the payment fails with nothing to say why, so the payer
 * checks it before the confirm screen (NearbyFlow's adoptSession).
 */
describe('session network', () => {
  it('round-trips the network the payee minted on', () => {
    const s = mintSession({ ...args, network: 'test' })
    expect(s.network).toBe('test')
    const back = decodeSession(encodeSession(s))
    expect(back.network).toBe('test')
    expect(sessionNetworkMismatch(back, 'test')).toBeNull()
  })

  it('omits n for a session minted without a network, and decodes it as unknown', () => {
    const s = mintSession(args)
    expect(s.network).toBeUndefined()
    const b64 = encodeSession(s).slice('bsvpay1:'.length).replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const body = JSON.parse(new TextDecoder().decode(Uint8Array.from(globalThis.atob(padded), c => c.charCodeAt(0))))
    expect('n' in body).toBe(false)
    const back = decodeSession(encodeSession(s))
    expect(back.network).toBeUndefined()
  })

  it('does not flag a session from an older payee that sends no network', () => {
    const back = decodeSession(encodeSession(mintSession(args)))
    expect(sessionNetworkMismatch(back, 'main')).toBeNull()
  })

  it('flags a payee on another network', () => {
    const back = decodeSession(encodeSession(mintSession({ ...args, network: 'test' })))
    expect(sessionNetworkMismatch(back, 'main')).toEqual({ theirs: 'test', mine: 'main' })
  })

  it('tells test and teratest apart', () => {
    const back = decodeSession(encodeSession(mintSession({ ...args, network: 'teratest' })))
    expect(sessionNetworkMismatch(back, 'test')).toEqual({ theirs: 'teratest', mine: 'test' })
  })

  it('keeps a network name it does not know, so a newer payee is still flagged, not read as no code', () => {
    const s = mintSession(args)
    const qr = encodeCustomQR({
      v: SESSION_VERSION,
      c: s.caps,
      s: 'AAAAAAAAAAAAAAAAAAAAAA',
      k: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      i: s.identityKey,
      a: 5000,
      p: s.derivationPrefix,
      x: s.derivationSuffix,
      n: 'futurenet'
    })
    const back = decodeSession(qr)
    expect(back.network).toBe('futurenet')
    expect(sessionNetworkMismatch(back, 'main')).toEqual({ theirs: 'futurenet', mine: 'main' })
  })

  it('refuses a network that is not a short lowercase name', () => {
    const s = mintSession(args)
    const base = {
      v: SESSION_VERSION,
      c: s.caps,
      s: 'AAAAAAAAAAAAAAAAAAAAAA',
      k: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      i: s.identityKey,
      a: 5000,
      p: s.derivationPrefix,
      x: s.derivationSuffix
    }
    for (const n of [1, null, '', 'Main', 'x'.repeat(33), 'main net', {}]) {
      expect(() => decodeSession(encodeCustomQR({ ...base, n }))).toThrow(CodecError)
    }
  })

  it('refuses a bad network at mint', () => {
    expect(() => mintSession({ ...args, network: 'Main' })).toThrow(CodecError)
    expect(() => mintSession({ ...args, network: '' })).toThrow(CodecError)
  })
})
