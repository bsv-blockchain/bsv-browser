/**
 * MessageBox as Messages uses it (deviceTransport.ts, lobby.ts): no overlay lookup on every call,
 * and push. Optional: a plain MessageBoxClient still works (the CLI passes one), just slower.
 *
 * - The plain client asks the overlay where an inbox is on every send, list and acknowledgement
 *   (measured: 0.3 s each, and 2.5 s whenever its tracker list expires, every 5 minutes). Hosts
 *   rarely change, so answers are kept for 10 minutes and passed as the explicit host.
 * - Push: `listen` joins this box's room on the server's WebSocket; a message arriving there rings
 *   (Messages then reads its box as usual). The server pushes only what was sent over the socket,
 *   so a send to someone on this same server goes over the socket while it's live; the server
 *   stores it as well, so polling still finds it.
 * - Acknowledgements go to the host a message was listed from.
 *
 * @bsv/message-box-client 2.8 reports whether the socket is live (`liveStatus`, `onLiveStatus`).
 * Older ones (the phone's 2.6) don't: there, pushes are still received, but sends stay on HTTP and
 * checks keep their usual pace, as nothing says the socket is up.
 */
import type { MessageBoxLike } from './deviceTransport'

type Listed = Awaited<ReturnType<MessageBoxLike['listMessages']>>[number]
interface Outgoing { recipient: string; messageBox: string; body: string }

/** The parts of @bsv/message-box-client's MessageBoxClient used here (2.6 has all but the live status). */
export interface MessageBoxClientLike {
  sendMessage (message: Outgoing, overrideHost?: string): Promise<unknown>
  sendLiveMessage? (message: Outgoing, overrideHost?: string): Promise<unknown>
  listMessages (args: { messageBox: string; acceptPayments?: boolean; host?: string }): Promise<Listed[]>
  acknowledgeMessage (args: { messageIds: string[]; host?: string }): Promise<unknown>
  resolveHostForRecipient (identityKey: string): Promise<string>
  queryAdvertisements (identityKey?: string, host?: string): Promise<Array<{ host: string }>>
  listenForLiveMessages? (args: { messageBox: string; onMessage: (message: unknown) => void }): Promise<void>
  onLiveStatus? (listener: (status: { state: string }) => void): () => void
  readonly liveStatus?: { state: string }
  disconnectWebSocket? (): Promise<void>
}

const HOST_TTL_MS = 10 * 60_000
const clean = (host: string): string => host.trim().replace(/\/+$/, '')

export function mailbox (mb: MessageBoxClientLike, ownHost: string, now: () => number = Date.now): MessageBoxLike {
  const own = clean(ownHost)
  const theirs = new Map<string, { host: Promise<string>; at: number }>()
  let mine = [own]
  let mineAt = 0
  let mineLoading = false
  /** messages listed from another of this profile's hosts: acknowledged there */
  const listedFrom = new Map<string, string>()
  /** Joining rooms one at a time: two at once could each open a socket on an older client. */
  let joining: Promise<unknown> = Promise.resolve()

  /** Where a person's inbox is: asked at most once per 10 minutes (one question in flight). */
  const hostOf = (person: string): Promise<string> => {
    const kept = theirs.get(person)
    if (kept && now() - kept.at < HOST_TTL_MS) return kept.host
    const host = mb.resolveHostForRecipient(person).then(clean, () => own)
    theirs.set(person, { host, at: now() })
    return host
  }
  /** This profile's inboxes: the app's server at once; any advertised elsewhere join after a lookup in the background. */
  const myHosts = (): string[] => {
    if (!mineLoading && now() - mineAt > HOST_TTL_MS) {
      mineLoading = true
      void mb.queryAdvertisements()
        .then(ads => { mine = [...new Set([own, ...ads.map(a => clean(a.host)).filter(Boolean)])] }, () => undefined)
        .finally(() => { mineAt = now(); mineLoading = false })
    }
    return mine
  }
  const live = (): boolean => mb.liveStatus?.state === 'live'

  const box: MessageBoxLike = {
    async sendMessage (message) {
      const host = await hostOf(message.recipient)
      try {
        // Same server and the socket is up: over the socket, which rings them. Else HTTP to their server.
        if (host === own && live() && mb.sendLiveMessage) return await mb.sendLiveMessage(message)
        return await mb.sendMessage(message, host)
      } catch (error) {
        theirs.delete(message.recipient)
        throw error
      }
    },
    async listMessages (args) {
      const hosts = myHosts()
      const settled = await Promise.allSettled(hosts.map(host => mb.listMessages({ ...args, host })))
      if (settled.every(r => r.status === 'rejected')) throw (settled[0] as PromiseRejectedResult).reason
      const out = new Map<string, Listed>()
      settled.forEach((r, i) => {
        if (r.status !== 'fulfilled') return
        for (const m of r.value) {
          if (out.has(m.messageId)) continue
          out.set(m.messageId, m)
          if (hosts[i] !== own) listedFrom.set(m.messageId, hosts[i])
        }
      })
      return [...out.values()]
    },
    async acknowledgeMessage ({ messageIds }) {
      const byHost = new Map<string, string[]>()
      for (const id of messageIds) {
        const host = listedFrom.get(id) ?? own
        listedFrom.delete(id)
        const list = byHost.get(host)
        if (list) list.push(id); else byHost.set(host, [id])
      }
      await Promise.all([...byHost].map(([host, ids]) => mb.acknowledgeMessage({ messageIds: ids, host })))
    },
    isLive: live,
    onLiveChange: listener => mb.onLiveStatus?.(() => listener()) ?? (() => {}),
    close: async () => { await mb.disconnectWebSocket?.() },
  }
  if (mb.listenForLiveMessages) {
    box.listen = (messageBox, onArrival) => {
      const run = joining.then(() => mb.listenForLiveMessages!({ messageBox, onMessage: () => onArrival() }))
      joining = run.catch(() => undefined)
      return run
    }
  }
  return box
}
