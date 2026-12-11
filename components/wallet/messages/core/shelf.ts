/** Where the invitation exchange keeps its private halves (managedInvitations.ts), in a `Kv`. */
import type { Kv } from './kv'
import { getJson, setJson } from './kv'
import type { PrivateHalfShelf, ShelvedInvitation } from './managedInvitations'

/** A Messages chat id (the MLS group's name). */
export const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], x => parseInt(x, 16))

export class KvShelf implements PrivateHalfShelf {
  constructor (private readonly kv: Kv) {}
  async hold (r: ShelvedInvitation) {
    await setJson(this.kv, `shelf/${r.ref}`, { ...r, half: hex(r.half), keyPackage: hex(r.keyPackage) })
  }
  async peek (ref: string) {
    const r = await getJson<any>(this.kv, `shelf/${ref}`)
    return r ? { ...r, half: unhex(r.half), keyPackage: unhex(r.keyPackage) } as ShelvedInvitation : undefined
  }
  async forInvite (inviteId: string) {
    for (const key of await this.kv.keys('shelf/')) {
      const r = await this.peek(key.slice(6))
      if (r?.inviteId === inviteId) return r
    }
    return undefined
  }
  async take (ref: string) {
    const r = await this.peek(ref)
    await this.kv.delete(`shelf/${ref}`)
    return r
  }
}
