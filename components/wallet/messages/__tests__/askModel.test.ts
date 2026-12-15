import i18next from 'i18next'
import { channelsResources } from '@/context/i18n/channelsTranslations'
import { timeUntil } from '@/utils/relativeTime'
import { ASK_NO, ASK_YES, askReactions, askSource, askStatusKey, askView, expiresWhen, isOneToOne, sendAskAnswer, showsAskCard } from '../askModel'
import type { AskCard, ChatMessage } from '../core/messenger'

const ME = '02' + 'a'.repeat(64)
const AGENT = '03' + 'b'.repeat(64)
const NOW = Date.parse('2026-12-15T10:00:00.000Z')
const IN_72H = new Date(NOW + 72 * 3600_000).toISOString()

const TEXT = 'Bob wants to talk to me.\nReact ✅ to allow them or ❌ to turn them away, or reply in the thread under this. It expires in 72 hours.\nRef du3h9k'

function question(ask: Partial<AskCard> = {}, m: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'q1', chat: 'c', device: 'd', person: AGENT, at: new Date(NOW).toISOString(), own: false, kind: 'text', body: TEXT,
    ask: { kind: 'pairing', choices: ['once', 'deny'], expires: IN_72H, lines: 1, ref: 'du3h9k', ...ask },
    ...m
  }
}

describe('when a question is drawn as a card', () => {
  const where = { oneToOne: true, agent: true }
  it('only for an agent\'s question to you in a one-to-one DM', () => {
    expect(showsAskCard(question(), where)).toBe(true)
    expect(showsAskCard(question({}, { own: true }), where)).toBe(false)
    expect(showsAskCard(question(), { oneToOne: false, agent: true })).toBe(false)
    expect(showsAskCard(question(), { oneToOne: true, agent: false })).toBe(false)
    expect(showsAskCard(question({}, { ask: undefined }), where)).toBe(false)
    expect(showsAskCard(question({}, { deleted: true }), where)).toBe(false)
  })
  it('a one-to-one DM is one other person, no name, not a channel or workspace', () => {
    expect(isOneToOne({ kind: 'dm', others: [AGENT] })).toBe(true)
    expect(isOneToOne({ kind: 'dm', others: [AGENT, ME] })).toBe(false)
    expect(isOneToOne({ kind: 'dm', others: [AGENT], name: 'Team' })).toBe(false)
    expect(isOneToOne({ kind: 'channel', others: [AGENT] })).toBe(false)
    expect(isOneToOne({ kind: 'workspace', others: [AGENT] })).toBe(false)
  })
  it('shows only the first `lines` lines of the source text', () => {
    expect(askSource(question())).toBe('Bob wants to talk to me.')
    const markdown = 'Run this?\n```\nls -la\n```\nReact ✅ to allow it.\nRef abc'
    expect(askSource(question({ kind: 'exec', lines: 4 }, { markdown }))).toBe('Run this?\n```\nls -la\n```')
  })
})

describe('the card\'s state and buttons', () => {
  it('waits with the kind\'s own buttons, in order', () => {
    const labels = (ask: Partial<AskCard>) => askView(question(ask), ME, NOW)!.buttons.map(b => [b.choice, b.label, b.primary])
    expect(labels({ kind: 'pairing' })).toEqual([['once', 'msg_ask_allow', true], ['deny', 'msg_ask_turn_away', false]])
    expect(labels({ kind: 'payment' })).toEqual([['once', 'msg_ask_let_pay', true], ['deny', 'msg_ask_dont_pay', false]])
    expect(labels({ kind: 'policy' })).toEqual([['once', 'msg_ask_raise_limits', false], ['deny', 'msg_ask_keep_limits', false]])
    expect(labels({ kind: 'exec', choices: ['once', 'always', 'deny'] })).toEqual([['once', 'msg_ask_allow_once', false], ['always', 'msg_ask_always_allow', false], ['deny', 'msg_ask_deny', false]])
    expect(askView(question(), ME, NOW)!.status).toBe('pending')
  })
  it('offers "Always allow" only for commands that allow it, and asks first', () => {
    expect(askView(question({ kind: 'exec', choices: ['once', 'deny'] }), ME, NOW)!.buttons.map(b => b.choice)).toEqual(['once', 'deny'])
    expect(askView(question({ kind: 'pairing', choices: ['once', 'always', 'deny'] }), ME, NOW)!.buttons.map(b => b.choice)).toEqual(['once', 'deny'])
    expect(askView(question({ kind: 'exec', choices: ['once', 'always', 'deny'] }), ME, NOW)!.buttons.find(b => b.choice === 'always')!.confirm).toBe(true)
  })
  it('a question too long to show can only be denied', () => {
    const view = askView(question({ kind: 'exec', choices: ['deny'] }), ME, NOW)!
    expect(view.denyOnly).toBe(true)
    expect(view.buttons.map(b => b.choice)).toEqual(['deny'])
    expect(askView(question(), ME, NOW)!.denyOnly).toBe(false)
  })
  it('says how it was decided, with no buttons', () => {
    const at = new Date(NOW).toISOString()
    expect(askView(question({ answered: { state: 'approved', choice: 'once', at } }), ME, NOW)).toMatchObject({ status: 'approved', buttons: [] })
    expect(askView(question({ answered: { state: 'approved', choice: 'always', at } }), ME, NOW)!.status).toBe('approved_always')
    expect(askView(question({ answered: { state: 'denied', at } }), ME, NOW)!.status).toBe('denied')
    expect(askView(question({ answered: { state: 'expired', at } }), ME, NOW)!.status).toBe('expired')
    expect(askView(question({ answered: { state: 'withdrawn', at } }), ME, NOW)!.status).toBe('withdrawn')
    // decided wins over a reaction or the clock
    expect(askView(question({ answered: { state: 'denied', at } }, { reactions: { [ASK_YES]: [ME] } }), ME, NOW + 100 * 3600_000)!.status).toBe('denied')
  })
  it('expires with no answer once `expires` passes', () => {
    const expiresAt = Date.parse(IN_72H)
    expect(askView(question(), ME, expiresAt - 1)!.status).toBe('pending')
    expect(askView(question(), ME, expiresAt)).toMatchObject({ status: 'expired', buttons: [] })
    expect(askView(question({}, { reactions: { [ASK_YES]: [ME] } }), ME, expiresAt + 1)!.status).toBe('expired')
  })
  it('has sent an answer once you reacted ✅ or ❌ or pressed a button, and can still change it', () => {
    expect(askView(question({}, { reactions: { [ASK_YES]: [ME] } }), ME, NOW)).toMatchObject({ status: 'sent' })
    expect(askView(question({}, { reactions: { [ASK_NO]: [ME] } }), ME, NOW)!.status).toBe('sent')
    expect(askView(question(), ME, NOW, { pressed: true })!.status).toBe('sent')
    expect(askView(question(), ME, NOW, { pressed: true })!.buttons).toHaveLength(2)
    // someone else's reaction is not your answer
    expect(askView(question({}, { reactions: { [ASK_YES]: [AGENT], '👍': [ME] } }), ME, NOW)!.status).toBe('pending')
  })
  it('has a status line for each state', () => {
    expect(askStatusKey('sent')).toBe('msg_ask_sent')
    expect(askStatusKey('approved')).toBe('msg_ask_allowed')
    expect(askStatusKey('approved_always')).toBe('msg_ask_allowed_always')
    expect(askStatusKey('denied')).toBe('msg_ask_declined')
    expect(askStatusKey('expired')).toBe('msg_ask_expired')
    expect(askStatusKey('withdrawn')).toBe('msg_ask_withdrawn')
  })
})

describe('what the buttons send', () => {
  it('reacts ✅ or ❌, taking your other one off first, never toggling the same one off', () => {
    expect(askReactions(question(), ME, 'once')).toEqual([ASK_YES])
    expect(askReactions(question(), ME, 'deny')).toEqual([ASK_NO])
    expect(askReactions(question({}, { reactions: { [ASK_NO]: [ME] } }), ME, 'once')).toEqual([ASK_NO, ASK_YES])
    expect(askReactions(question({}, { reactions: { [ASK_YES]: [ME] } }), ME, 'deny')).toEqual([ASK_YES, ASK_NO])
    expect(askReactions(question({}, { reactions: { [ASK_YES]: [ME] } }), ME, 'once')).toEqual([])
    expect(askReactions(question(), ME, 'always')).toEqual([])
    expect(askReactions(question({}, { reactions: { [ASK_NO]: [ME] } }), ME, 'always')).toEqual([ASK_NO])
  })
  it('"always" is the thread reply "always" under the question', async () => {
    const messenger = { react: jest.fn(async () => {}), send: jest.fn(async () => 'r1') }
    await sendAskAnswer(messenger, 'c', question({ kind: 'exec', choices: ['once', 'always', 'deny'] }), ME, 'always')
    expect(messenger.send).toHaveBeenCalledWith('c', 'always', { thread: 'q1' })
    expect(messenger.react).not.toHaveBeenCalled()
  })
  it('a change of mind removes the old reaction, then adds the new one', async () => {
    const messenger = { react: jest.fn(async () => {}), send: jest.fn(async () => undefined) }
    await sendAskAnswer(messenger, 'c', question({}, { reactions: { [ASK_YES]: [ME] } }), ME, 'deny')
    expect(messenger.react.mock.calls).toEqual([['c', 'q1', ASK_YES], ['c', 'q1', ASK_NO]])
    expect(messenger.send).not.toHaveBeenCalled()
  })
})

describe('when it expires', () => {
  it('reads as a coming time: hours up to three days, then days, minutes under an hour and a half', () => {
    expect(timeUntil(NOW + 72 * 3600_000, 'en', NOW)).toBe('in 72 hours')
    expect(timeUntil(NOW + 71.6 * 3600_000, 'en', NOW)).toBe('in 72 hours')
    expect(timeUntil(NOW + 5 * 3600_000, 'en', NOW)).toBe('in 5 hours')
    expect(timeUntil(NOW + 4 * 86400_000, 'en', NOW)).toBe('in 4 days')
    expect(timeUntil(NOW + 42 * 60_000, 'en', NOW)).toBe('in 42 minutes')
    expect(timeUntil(NOW + 5_000, 'en', NOW)).toBe('in 1 minute')
  })
  it('falls back to the date and time where there is no relative time (Hermes)', () => {
    const original = Intl.RelativeTimeFormat
    try {
      ;(Intl as { RelativeTimeFormat?: unknown }).RelativeTimeFormat = undefined
      expect(timeUntil(NOW + 3600_000, 'en', NOW)).toBeUndefined()
      const text = expiresWhen(Date.parse(IN_72H), 'en-AU', NOW)
      expect(text).toMatch(/18/)
      expect(text).toMatch(/Dec/)
    } finally {
      ;(Intl as { RelativeTimeFormat?: unknown }).RelativeTimeFormat = original
    }
    expect(expiresWhen(Date.parse(IN_72H), 'en', NOW)).toBe('in 72 hours')
  })
})

describe('the card\'s copy', () => {
  const make = async (lang: string) => {
    const i18n = i18next.createInstance()
    await i18n.init({ lng: lang, fallbackLng: 'en', resources: Object.fromEntries(Object.entries(channelsResources).map(([l, r]) => [l, { translation: r }])), interpolation: { escapeValue: false } })
    return i18n
  }
  it('reads as the spec says in English', async () => {
    const i = await make('en')
    expect(i.t('msg_ask_header', { name: 'Robo' })).toBe('Robo asks')
    expect(i.t('msg_ask_expires', { when: 'in 72 hours' })).toBe('Expires in 72 hours')
    expect(i.t('msg_ask_sent', { name: 'Robo' })).toBe('Answer sent. Waiting for Robo.')
    expect(i.t('msg_ask_expired')).toBe('Expired. Nothing happened.')
    expect(i.t('msg_ask_deny_only')).toBe('It\'s too long to show here, so it can only be denied.')
    expect(i.t('msg_ask_always_confirm')).toBe('Allow commands like this from now on?')
  })
  it('every label and status line exists in every language', () => {
    const keys = Object.keys(channelsResources.en).filter(k => k.startsWith('msg_ask_'))
    expect(keys.length).toBe(20)
    for (const lang of Object.keys(channelsResources)) for (const key of keys) expect(channelsResources[lang][key]?.trim()).toBeTruthy()
  })
})
