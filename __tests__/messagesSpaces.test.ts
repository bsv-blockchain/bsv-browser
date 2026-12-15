import i18next from 'i18next'
import { channelsResources } from '@/context/i18n/channelsTranslations'
import { isInviteLinkUrl } from '@/utils/deepLinkSchemes'
import { cleanEmojiCounts, emojiStore } from '@/components/wallet/messages/messagesPrefs'
import { buildRows } from '@/components/wallet/messages/rowItems'
import { frequentEmoji, noteEmojiUse, DEFAULT_FREQUENT } from '@/components/wallet/messages/core/emoji'
import { inviteLinkUrl, parseInviteLink } from '@/components/wallet/messages/core/spaces'
import {
  buildChips,
  canEditMessage,
  canPost,
  canRemoveMessage,
  channelEdit,
  convertTargets,
  isAgent,
  isSelfChosen,
  pickName,
  memberStanding,
  pinOf,
  splitAgentChats,
  chipForChat,
  initials,
  resolveChip,
  channelsIn,
  dmsOf,
  emojiRows,
  headIndexes,
  isAdmin,
  linkHref,
  linkStatus,
  mentionMatches,
  orderThreads,
  pickWorkspace,
  requestKind,
  workspacesOf,
  spaceHue,
} from '@/components/wallet/messages/spaceModel'
import type { ChatMessage, ChatSummary, ThreadSummary } from '@/components/wallet/messages/core/messenger'

const W = '03' + 'a'.repeat(64)
const chat = (over: Partial<ChatSummary>): ChatSummary =>
  ({ id: 'c', persons: [W], createdBy: W, state: 'active', createdAt: '2026-01-01T00:00:00.000Z', kind: 'dm', others: [], unread: 0, lastAt: '2026-01-01T00:00:00.000Z', ...over }) as ChatSummary
const space = (kind: 'workspace' | 'channel', name: string, extra: Record<string, unknown> = {}) => ({ kind, name, admins: [W], rev: 1, by: W, at: '2026-01-01T00:00:00.000Z', ...extra }) as never

describe('workspaces, channels and DMs', () => {
  const chats = [
    chat({ id: 'w2', kind: 'workspace', name: 'Zed', x: space('workspace', 'Zed') }),
    chat({ id: 'w1', kind: 'workspace', name: 'Acme', x: space('workspace', 'Acme') }),
    chat({ id: 'c2', kind: 'channel', name: 'random', x: space('channel', 'random', { ws: 'w1' }) }),
    chat({ id: 'c1', kind: 'channel', name: 'general', x: space('channel', 'general', { ws: 'w1' }) }),
    chat({ id: 'c3', kind: 'channel', name: 'other', x: space('channel', 'other', { ws: 'w2' }) }),
    chat({ id: 'd1', kind: 'dm' }),
    chat({ id: 'w3', kind: 'workspace', name: 'Gone', state: 'left' })
  ]
  it('lists workspaces A to Z, leaving out ones left', () => {
    expect(workspacesOf(chats).map(w => w.id)).toEqual(['w1', 'w2'])
  })
  it('picks the saved workspace while it exists, else the first', () => {
    const ws = workspacesOf(chats)
    expect(pickWorkspace(ws, 'w2')).toBe('w2')
    expect(pickWorkspace(ws, 'nope')).toBe('w1')
    expect(pickWorkspace([], 'w2')).toBeUndefined()
  })
  it("lists one workspace's channels A to Z, and every DM", () => {
    expect(channelsIn(chats, 'w1').map(c => c.id)).toEqual(['c1', 'c2'])
    expect(dmsOf(chats).map(c => c.id)).toEqual(['d1'])
  })
  it('names what an invitation is for', () => {
    expect(requestKind(chat({ kind: 'workspace', space: { kind: 'workspace' } }))).toBe('workspace')
    expect(requestKind(chat({ kind: 'channel', space: { kind: 'channel', ws: 'w1' } }))).toBe('channel')
    expect(requestKind(chat({ kind: 'dm' }))).toBe('chat')
  })
  it('knows admins and when people can post', () => {
    const c = chat({ kind: 'channel', x: space('channel', 'a', { ws: 'w1' }) })
    expect(isAdmin(c, W)).toBe(true)
    expect(isAdmin(c, '02' + 'b'.repeat(64))).toBe(false)
    expect(isAdmin(chat({}), W)).toBe(false)
    expect(canPost(c)).toBe(true)
    expect(canPost({ ...c, x: { ...c.x!, archived: true } })).toBe(false)
    expect(canPost({ ...c, state: 'joining' })).toBe(false)
  })
})

describe('chips row', () => {
  const WS1 = '8f2c1d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
  const WS2 = '9a2c1d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
  const chats = [
    chat({ id: WS2, kind: 'workspace', name: 'Zed', x: space('workspace', 'Zed'), state: 'joining' }),
    chat({ id: WS1, kind: 'workspace', name: 'Acme', x: space('workspace', 'Acme'), knocks: [{ person: W, device: 'd', at: 'x' }] }),
    chat({ id: 'c1', kind: 'channel', name: 'general', unread: 2, x: space('channel', 'general', { ws: WS1 }) }),
    chat({ id: 'c2', kind: 'channel', name: 'muted', unread: 5, muted: true, x: space('channel', 'muted', { ws: WS1 }) }),
    chat({ id: 'd1', kind: 'dm', unread: 3 }),
    chat({ id: 'd2', kind: 'dm', unread: 1, muted: true })
  ]
  const requests = [chat({ id: 'r1', kind: 'dm', state: 'request' }), chat({ id: 'r2', kind: 'workspace', state: 'request', space: { kind: 'workspace' } })]
  it('is Direct messages, Threads, then workspaces A to Z', () => {
    const chips = buildChips(chats, requests, 4)
    expect(chips.map(c => c.id)).toEqual(['dms', 'threads', WS1, WS2])
    expect(chips.map(c => c.kind)).toEqual(['dms', 'threads', 'workspace', 'workspace'])
  })
  it('counts unread DMs plus requests, leaving out muted chats', () => {
    const [dms, threads, acme, zed] = buildChips(chats, requests, 4)
    expect(dms.unread).toBe(3 + 2)
    expect(threads.unread).toBe(4)
    expect(acme.unread).toBe(2)
    expect(acme.attention).toBe(true)
    expect(zed.attention).toBe(false)
  })
  it('marks a workspace that has not let you in yet', () => {
    const chips = buildChips(chats, requests, 0)
    expect(chips.find(c => c.id === WS2)?.waiting).toBe(true)
    expect(chips.find(c => c.id === WS1)?.waiting).toBe(false)
  })
  it('keeps the saved chip while it exists, else Direct messages', () => {
    const chips = buildChips(chats, requests, 0)
    expect(resolveChip(chips, WS1)).toBe(WS1)
    expect(resolveChip(chips, 'threads')).toBe('threads')
    expect(resolveChip(chips, 'dms')).toBe('dms')
    expect(resolveChip(chips, 'gone')).toBe('dms')
    expect(resolveChip(chips, undefined)).toBe('dms')
  })
  it('selects the chip a chat belongs under', () => {
    const ids = [WS1, WS2]
    expect(chipForChat(chat({ kind: 'dm' }), ids)).toBe('dms')
    expect(chipForChat(chat({ id: WS1, kind: 'workspace' }), ids)).toBe(WS1)
    expect(chipForChat(chat({ kind: 'channel', x: space('channel', 'a', { ws: WS2 }) }), ids)).toBe(WS2)
    expect(chipForChat(chat({ kind: 'channel', state: 'joining', space: { kind: 'channel', ws: WS1 } }), ids)).toBe(WS1)
    expect(chipForChat(chat({ kind: 'channel', x: space('channel', 'a', { ws: 'not-mine' }) }), ids)).toBe('dms')
    expect(chipForChat(chat({ kind: 'channel', state: 'request', space: { kind: 'channel', ws: WS1 } }), ids)).toBe('dms')
  })
  it('makes initials for a workspace tile', () => {
    expect(initials('Acme')).toBe('AC')
    expect(initials('  my team ')).toBe('MT')
    expect(initials('Big Blue Sky')).toBe('BB')
    expect(initials('')).toBe('?')
  })
})

describe('invite links', () => {
  it('tells stopped, expired and working links apart', () => {
    const now = '2026-06-01T00:00:00.000Z'
    expect(linkStatus({ revoked: true }, now)).toBe('revoked')
    expect(linkStatus({ until: '2026-05-01T00:00:00.000Z' }, now)).toBe('expired')
    expect(linkStatus({ until: '2026-07-01T00:00:00.000Z' }, now)).toBe('active')
    expect(linkStatus({}, now)).toBe('active')
  })
  it('recognises a join link, and the core parses what it makes', () => {
    const fields = { ws: '8f2c1d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f', by: W, token: 'a'.repeat(32), name: 'My team' }
    const url = inviteLinkUrl(fields)
    expect(isInviteLinkUrl(url)).toBe(true)
    expect(isInviteLinkUrl('BSV-Browser://JOIN?x=1')).toBe(true)
    expect(isInviteLinkUrl('bsv-browser://pair?x=1')).toBe(false)
    expect(isInviteLinkUrl(undefined)).toBe(false)
    expect(parseInviteLink(url)).toEqual(fields)
  })
})

describe('threads list', () => {
  const t = (id: string, unread: number, lastAt: string) => ({ chat: 'c', parent: id, count: 2, unread, lastAt, persons: [] }) as ThreadSummary
  it('puts unread threads first, then newest reply first', () => {
    const out = orderThreads([t('a', 0, '2026-01-03T00:00:00Z'), t('b', 1, '2026-01-01T00:00:00Z'), t('c', 0, '2026-01-04T00:00:00Z'), t('d', 2, '2026-01-02T00:00:00Z')])
    expect(out.map(x => x.parent)).toEqual(['d', 'b', 'c', 'a'])
  })
})

describe('emoji picker rows', () => {
  const e = (emoji: string) => ({ emoji, group: 'smileys' as const, name: emoji })
  it('chunks each section into rows under its heading', () => {
    const rows = emojiRows([{ id: 'frequent', title: 'F', emoji: [e('a'), e('b'), e('c')] }, { id: 'empty', title: 'E', emoji: [] }, { id: 'flags', title: 'G', emoji: [e('d')] }], 2)
    expect(rows.map(r => (r.kind === 'head' ? `#${r.title}` : r.emoji.map(x => x.emoji).join(''))).join(' ')).toBe('#F ab c #G d')
    expect(headIndexes(rows)).toEqual({ frequent: 0, flags: 3 })
  })
  it('leaves out the heading for a search result and never makes empty rows', () => {
    expect(emojiRows([{ id: 'search', title: '', emoji: [e('a')] }], 0).map(r => r.kind)).toEqual(['row'])
    expect(emojiRows([{ id: 'search', title: '', emoji: [] }], 8)).toEqual([])
  })
})

describe('frequently used emoji', () => {
  it('starts with the defaults and moves used ones to the front', () => {
    const counts: Record<string, number> = {}
    const store = { get: () => counts, set: (c: Record<string, number>) => Object.assign(counts, c) }
    expect(frequentEmoji(store, 3)).toEqual(DEFAULT_FREQUENT.slice(0, 3))
    noteEmojiUse(store, '🦄')
    noteEmojiUse(store, '🦄')
    expect(frequentEmoji(store, 2)[0]).toBe('🦄')
  })
  it('keeps only sensible counts from storage', () => {
    expect(cleanEmojiCounts({ '👍': 3, bad: 'x', '🙂': -1, '🎉': 2.7 })).toEqual({ '👍': 3, '🎉': 2 })
    expect(cleanEmojiCounts(null)).toEqual({})
    expect(cleanEmojiCounts([1, 2])).toEqual({})
  })
  it('counts through the per-profile store', () => {
    const store = emojiStore('profile-a')
    expect(store.get()).toBeNull()
    noteEmojiUse(store, '🔥')
    expect(emojiStore('profile-a').get()).toEqual({ '🔥': 1 })
    expect(emojiStore('profile-b').get()).toBeNull()
  })
})

describe('composer helpers', () => {
  it('accepts web addresses, adding https:// when none is typed', () => {
    expect(linkHref('example.com/a')).toBe('https://example.com/a')
    expect(linkHref(' https://example.com ')).toBe('https://example.com')
    expect(linkHref('http://localhost:3000')).toBe('http://localhost:3000')
  })
  it('reads "host:port" as an address, not as a scheme', () => {
    expect(linkHref('example.com:8080/docs')).toBe('https://example.com:8080/docs')
    expect(linkHref('localhost:3000')).toBe('https://localhost:3000')
    expect(linkHref('mailto:a@b.co')).toBeUndefined()
    expect(linkHref('data:text/html,hi.there')).toBeUndefined()
  })
  it('refuses anything else', () => {
    expect(linkHref('')).toBeUndefined()
    expect(linkHref('javascript:alert(1)')).toBeUndefined()
    expect(linkHref('two words.com')).toBeUndefined()
    expect(linkHref('nodots')).toBeUndefined()
  })
  it('suggests people whose names start with what is typed first', () => {
    const people = [{ name: 'Bob Marley' }, { name: 'Alice' }, { name: 'Rob' }, { name: 'Albert' }]
    expect(mentionMatches(people, 'al').map(p => p.name)).toEqual(['Alice', 'Albert'])
    expect(mentionMatches(people, 'ob').map(p => p.name)).toEqual(['Bob Marley', 'Rob'])
    expect(mentionMatches(people, '', 2)).toHaveLength(2)
  })
})

describe('conversation rows', () => {
  const msg = (id: string, over: Partial<ChatMessage> = {}): ChatMessage =>
    ({ id, chat: 'c', device: 'd', person: W, at: '2026-01-01T10:00:00.000Z', own: false, kind: 'text', body: id, ...over }) as ChatMessage
  const opts = { me: '02' + 'b'.repeat(64), locale: 'en', nameOf: (k: string) => k.slice(0, 4), avatarOf: () => undefined, t: (k: string) => k, now: Date.parse('2026-01-01T11:00:00.000Z') }
  it('adds the replies line under a message with a thread', () => {
    const rows = buildRows([msg('a'), msg('b')], { ...opts, threadInfo: id => (id === 'a' ? { count: 3, unread: 1, persons: [W, '02' + 'c'.repeat(64)], lastAt: '2026-01-01T10:30:00.000Z' } : { count: 0, unread: 0, persons: [] }) })
    expect(rows[0].replyCount).toBe(3)
    expect(rows[0].replyUnread).toBe(1)
    expect(rows[0].replyFaces.split(',')).toHaveLength(2)
    expect(rows[0].replyLast).not.toBe('')
    expect(rows[1].replyCount).toBe(0)
  })
  it('marks an also-sent reply, with the excerpt of its parent', () => {
    const rows = buildRows([msg('a', { body: 'Hello there' }), msg('r', { thread: 'a', alsoChat: true })], opts)
    expect(rows[1].alsoThread).toBe(true)
    expect(rows[1].alsoExcerpt).toBe('Hello there')
    expect(rows[1].first).toBe(true)
    expect(rows[0].alsoThread).toBe(false)
  })
  it('does not mark replies inside the thread itself', () => {
    const rows = buildRows([msg('a'), msg('r', { thread: 'a', alsoChat: true })], { ...opts, inThread: true })
    expect(rows[1].alsoThread).toBe(false)
  })
  it('groups messages by sender and day, and keeps quoted replies', () => {
    const rows = buildRows([msg('a'), msg('b', { at: '2026-01-01T10:01:00.000Z' }), msg('c', { at: '2026-01-02T10:00:00.000Z', replyTo: 'a' })], opts)
    expect(rows.map(r => [r.first, r.last, r.newDay])).toEqual([[true, false, true], [false, true, false], [true, true, true]])
    expect(rows[2].quoteBody).toBe('a')
  })
})

describe('agents', () => {
  const A = '02' + 'a'.repeat(64)
  const B = '02' + 'b'.repeat(64)
  const devices: Record<string, unknown[]> = { [A]: [{ d: '1' }, { d: '2', kind: 'agent' }], [B]: [{ d: '3' }] }
  const devicesOf = (p: string) => devices[p] ?? []
  it('is an agent when any device says so, and a person when none does or the field is absent', () => {
    expect(isAgent(devicesOf, A)).toBe(true)
    expect(isAgent(devicesOf, B)).toBe(false)
    expect(isAgent(devicesOf, 'unknown')).toBe(false)
  })
  it('gives agent chats their own section', () => {
    const dm = (id: string, others: string[]) => ({ id, others })
    const { people, agents } = splitAgentChats([dm('1', [A]), dm('2', [B]), dm('3', [A, B])], p => isAgent(devicesOf, p))
    expect(agents.map(c => c.id)).toEqual(['1'])
    expect(people.map(c => c.id)).toEqual(['2', '3'])
  })
})

describe('editing, deleting, pins, standing', () => {
  it('lets you edit your own live text messages only', () => {
    expect(canEditMessage({ own: true, kind: 'text' })).toBe(true)
    expect(canEditMessage({ own: false, kind: 'text' })).toBe(false)
    expect(canEditMessage({ own: true, kind: 'payment' })).toBe(false)
    expect(canEditMessage({ own: true, kind: 'text', deleted: true })).toBe(false)
  })
  it('lets you remove your own messages, and anyones as an admin, but not twice', () => {
    expect(canRemoveMessage({ own: true }, false)).toBe(true)
    expect(canRemoveMessage({ own: false }, false)).toBe(false)
    expect(canRemoveMessage({ own: false }, true)).toBe(true)
    expect(canRemoveMessage({ own: true, deleted: true }, true)).toBe(false)
  })
  it('finds a pin and names a member as invited or joined', () => {
    const pins = [{ id: 'a', by: W, at: 'x' }]
    expect(pinOf(pins, 'a')?.by).toBe(W)
    expect(pinOf(pins, 'b')).toBeUndefined()
    expect(pinOf(undefined, 'a')).toBeUndefined()
    expect(memberStanding(true)).toBe('joined')
    expect(memberStanding(false)).toBe('invited')
  })
  it('saves only the channel fields an admin touched, so a rename made meanwhile stays', () => {
    // nothing typed: the screen follows the channel, even after another admin renamed it
    expect(channelEdit({ name: null, topic: null }, { name: 'renamed', topic: 'old topic' })).toEqual({ dirty: false, change: {} })
    // only the topic typed: the name another admin set is left alone
    expect(channelEdit({ name: null, topic: 'new topic' }, { name: 'renamed', topic: 'old topic' })).toEqual({ dirty: true, change: { topic: 'new topic' } })
    // a name typed that makes the same channel name changes nothing
    expect(channelEdit({ name: 'Renamed ', topic: null }, { name: 'renamed' })).toEqual({ dirty: false, change: {} })
    expect(channelEdit({ name: 'Big News', topic: null }, { name: 'renamed' })).toEqual({ dirty: true, change: { name: 'Big News' } })
    // clearing the topic is a change
    expect(channelEdit({ name: null, topic: '' }, { name: 'a', topic: 'old' })).toEqual({ dirty: true, change: { topic: '' } })
  })
  it('offers active workspaces to turn a group DM into a channel of', () => {
    const w = (id: string, state: ChatSummary['state']) => chat({ id, kind: 'workspace', name: id, state, x: space('workspace', id) })
    expect(convertTargets([w('b', 'active'), w('a', 'joining'), w('c', 'active')]).map(x => x.id)).toEqual(['b', 'c'])
  })
  it('shows a workspace picture on its chip, and who pinned a message and who sent it as an agent in its row', () => {
    const icon = 'data:image/png;base64,AAAA'
    const chips = buildChips([chat({ id: 'w', kind: 'workspace', name: 'W', x: space('workspace', 'W', { icon }) })], [], 0)
    expect(chips[2].icon).toBe(icon)
    const m = { id: 'a', chat: 'c', device: 'd', person: W, at: '2026-01-01T10:00:00.000Z', own: false, kind: 'text', body: 'hi' } as ChatMessage
    const rows = buildRows([m], { me: '02' + 'b'.repeat(64), locale: 'en', nameOf: k => k.slice(0, 4), avatarOf: () => undefined, t: k => k, isAgent: p => p === W, pins: [{ id: 'a', by: W, at: 'x' }] })
    expect(rows[0].agent).toBe(true)
    expect(rows[0].pinnedBy).toBe('03aa')
  })
})

describe('copy in every language', () => {
  const PLURAL = /^(.+)_(zero|one|two|few|many|other)$/
  const en = Object.keys(channelsResources.en).filter(k => !PLURAL.test(k))
  const holes = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort().join()
  it.each(Object.keys(channelsResources))('%s has every key with the same placeholders', lang => {
    const keys = Object.keys(channelsResources[lang])
    // the same keys, plus the plural forms that language needs (key_one, key_few ...), each of a key that exists
    expect(keys.filter(k => !PLURAL.test(k)).sort()).toEqual([...en].sort())
    for (const k of keys.filter(k => PLURAL.test(k))) expect(en).toContain(k.replace(PLURAL, '$1'))
    for (const key of en) {
      expect(holes(channelsResources[lang][key])).toBe(holes(channelsResources.en[key]))
      expect(channelsResources[lang][key].trim()).not.toBe('')
    }
  })
  it('has no em dashes and never says "identity key" or "message box"', () => {
    for (const value of Object.values(channelsResources.en)) expect(value).not.toMatch(/—|identity key|message box/i)
  })
})

describe('plural member counts', () => {
  const make = async (lang: string) => {
    const i18n = i18next.createInstance()
    await i18n.init({ lng: lang, fallbackLng: 'en', resources: Object.fromEntries(Object.entries(channelsResources).map(([l, r]) => [l, { translation: r }])), interpolation: { escapeValue: false } })
    return i18n
  }
  it('says "1 member" and "2 members" in English', async () => {
    const i = await make('en')
    expect(i.t('msg_members_count', { count: 1 })).toBe('1 member')
    expect(i.t('msg_members_count', { count: 2 })).toBe('2 members')
    expect(i.t('msg_members_count', { count: 0 })).toBe('0 members')
  })
  it('uses each language\'s own forms', async () => {
    expect((await make('ru')).t('msg_members_count', { count: 1 })).toBe('1 участник')
    expect((await make('ru')).t('msg_members_count', { count: 3 })).toBe('3 участника')
    expect((await make('ru')).t('msg_members_count', { count: 5 })).toBe('5 участников')
    expect((await make('pl')).t('msg_members_count', { count: 3 })).toBe('3 członków')
    expect((await make('ar')).t('msg_members_count', { count: 2 })).toBe('عضوان')
    expect((await make('fr')).t('msg_members_count', { count: 1 })).toBe('1 membre')
    expect((await make('zh')).t('msg_members_count', { count: 1 })).toBe('1 位成员')
    expect((await make('ja')).t('msg_members_count', { count: 5 })).toBe('5人のメンバー')
  })
})

describe('name order', () => {
  it('prefers a contact, then a certified name, then the one they chose, then the identifier', () => {
    expect(pickName({ contact: 'Ann', overlay: 'Anna', chosen: 'Annie' }, '03ab…')).toBe('Ann')
    expect(pickName({ overlay: 'Anna', chosen: 'Annie' }, '03ab…')).toBe('Anna')
    expect(pickName({ chosen: 'Annie' }, '03ab…')).toBe('Annie')
    expect(pickName({}, '03ab…')).toBe('03ab…')
    expect(pickName({ contact: '  ', overlay: '', chosen: ' Annie ' }, '03ab…')).toBe('Annie')
  })
  it('marks only a name that nothing else backs as self-chosen', () => {
    expect(isSelfChosen({ chosen: 'Annie' })).toBe(true)
    expect(isSelfChosen({ contact: 'Ann', chosen: 'Annie' })).toBe(false)
    expect(isSelfChosen({ overlay: 'Anna', chosen: 'Annie' })).toBe(false)
    expect(isSelfChosen({})).toBe(false)
  })
})

describe('workspace colours', () => {
  // Desktop's messagesModel.spaceHue must give these same hues (generatedNames.test.ts there).
  it('comes from the workspace id, the same on every device', () => {
    expect(spaceHue('36b0e89d-cbba-4a7a-83b3-bd7e1e81e665')).toBe(144)
    expect(spaceHue('ws-alpha')).toBe(216)
    expect(spaceHue('ws-beta')).toBe(137)
    expect(spaceHue('')).toBe(50)
  })
})
