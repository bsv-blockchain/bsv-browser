/**
 * Copy from BSV Desktop: the native link to the desktop (ios/…Module.swift, android/…Module.kt).
 * Finds the desktop's one-time Bonjour instance from the QR, on the local network or over AWDL,
 * connects (private and link-local addresses only) and carries the protocol's frames. Missing in
 * builds made before the module: `available()` is false and the screen says to update.
 */
import { requireOptionalNativeModule } from 'expo'
import type { FramePipe } from '@/utils/walletCopy/protocol'

type EventSubscription = { remove(): void }

type Native = {
  connect(instance: string, timeoutMs: number, allowLoopback: boolean): Promise<{ id: string, address: string }>
  /** Android, test builds only: no discovery (an emulator behind NAT) */
  connectDirect?(host: string, port: number): Promise<{ id: string, address: string }>
  send(id: string, base64: string): Promise<boolean>
  close(id: string): void
  addListener(event: 'onFrame', listener: (e: { id: string, data: string }) => void): EventSubscription
  addListener(event: 'onClose', listener: (e: { id: string, reason: string }) => void): EventSubscription
}

const native = requireOptionalNativeModule<Native>('WalletCopyTransport')

export const available = (): boolean => native !== null

const toBase64 = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
const fromBase64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), c => c.charCodeAt(0))

export class CopyTransportError extends Error {
  constructor (readonly code: 'unavailable' | 'not-found' | 'not-local' | 'failed', detail?: string) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'CopyTransportError'
  }
}

/**
 * Test builds only: the next connection goes straight to `host:port` instead of discovering the
 * desktop (an Android emulator is behind NAT and can't see Bonjour). Set from a test link's `xh`
 * parameter (app/+native-intent.ts); used once. Shipped builds never set it.
 */
let testDirectHost: string | null = null
export function setTestDirectHost (hostPort: string | null): void {
  if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1') testDirectHost = hostPort
}

/** Find the desktop and connect: a FramePipe for the protocol, and where it is. */
export async function connectToDesktop (instance: string, timeoutMs = 20_000): Promise<{ pipe: FramePipe, address: string }> {
  if (!native) throw new CopyTransportError('unavailable')
  let link: { id: string, address: string }
  try {
    // a simulator reaches the Mac it runs on over loopback: test builds only
    const direct = process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1' ? testDirectHost : null
    testDirectHost = null
    const at = direct ? /^\[?([^\]]+?)\]?:(\d+)$/.exec(direct) : null
    link = at && native.connectDirect
      ? await native.connectDirect(at[1], Number(at[2]))
      : await native.connect(instance, timeoutMs, process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1')
  } catch (error) {
    // the native side puts the reason in the code (Expo drops a rejection's description on iOS)
    const code = `${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? ''}`
    throw new CopyTransportError(code.includes('not-local') ? 'not-local' : code.includes('not-found') ? 'not-found' : 'failed', code.trim())
  }
  const queue: Uint8Array[] = []
  const waiters: Array<{ resolve: (f: Uint8Array) => void, reject: (e: Error) => void }> = []
  let closed = false
  const onFrame = native.addListener('onFrame', e => {
    if (e.id !== link.id) return
    const frame = fromBase64(e.data)
    const w = waiters.shift()
    if (w) w.resolve(frame); else queue.push(frame)
  })
  const onClose = native.addListener('onClose', e => {
    if (e.id !== link.id) return
    closed = true
    for (const w of waiters.splice(0)) w.reject(new Error('closed'))
    onFrame.remove(); onClose.remove()
  })
  const pipe: FramePipe = {
    async send (frame) { if (closed || !(await native.send(link.id, toBase64(frame)))) throw new Error('send failed') },
    next: async () => {
      const f = queue.shift()
      if (f) return f
      if (closed) throw new Error('closed')
      return await new Promise((resolve, reject) => waiters.push({ resolve, reject }))
    },
    close () { if (!closed) native.close(link.id) },
  }
  return { pipe, address: link.address }
}
