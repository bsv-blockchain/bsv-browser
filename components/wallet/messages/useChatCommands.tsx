/**
 * Runs chat commands (BRC-218) typed in a chat's composer, and holds the local responses they
 * leave. `interpret(text)` says what to do with what was typed: send it as a message (chat, or
 * "//" made "/"), or it was a command and is handled. /pay and /tip open the app's Pay screen
 * filled in (the wallet confirms; the card follows once it is paid); /request asks first in a small
 * sheet; /cancel, /whois, /standing and /help answer here. Only text typed in your own composer
 * comes through here, and nothing a local response says is sent or saved. A chat keeps the newest
 * three local responses. A command that is refused, or a /request that isn't sent, leaves the draft
 * in the composer to fix (`interpret` says `{ handled: false }`), as on desktop.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWalletManagers } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { makeIdentityClient, resolveIdentity } from '@bsv/expo-wallet-toolbox/ui/resolveIdentity'
import type { WalletInterface } from '@bsv/sdk'
import { useGrantManager } from '@/components/browser/WalletAccess'
import { readWalletGrants } from '@/utils/walletGrants'
import { ErrorCard, HelpCard, StandingCard, WhoisCard, type StandingData, type WhoisData } from './CommandCards'
import { amountLine, DEFAULT_TIP_SATS, helpTopic, payParams, pushResponse, recipientLabel, resolveRecipient, withTimeout, workingLinks } from './commandModel'
import { appRateDeps, loadSatsPerUnit } from './rateLoader'
import { commandLine, parseCommand, readInput, satsOf, type Amount, type CommandError } from './core/commands'
import { useTypedAmountText } from './useAmountText'
import { payInChat, requestPaidHere, useMessages } from './messagesStore'
import { addContactRoute, chatTitle } from './names'
import { isAgent } from './spaceModel'
import type { ChatMessage, ChatSummary } from './core/messenger'
import { friendlyError } from './errors'

type Local =
  | { id: number; kind: 'help'; topic?: string }
  | { id: number; kind: 'error'; text: string }
  | { id: number; kind: 'whois'; data: WhoisData }
  | { id: number; kind: 'standing'; data: StandingData }

interface PendingRequest {
  to: string
  label: string
  name: string
  sats: number
  amount: Amount
  memo?: string
}

export function useChatCommands({ chat, me, people, mentionable }: {
  chat: ChatSummary | undefined
  me: string
  people: { nameOf: (k: string) => string; avatarOf: (k: string) => string | undefined; isContact: (k: string) => boolean; suggestedName?: (k: string) => string }
  mentionable: Array<{ person: string; name: string }>
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const { contacts } = useContactNames()
  const { managers, adminOriginator } = useWalletManagers()
  const grantManager = useGrantManager()
  const [locals, setLocals] = useState<Local[]>([])
  const [pending, setPending] = useState<PendingRequest | null>(null)
  const [busy, setBusy] = useState(false)
  // set at once (state lags a tap): a second tap while a request is going out does nothing
  const sending = useRef(false)
  const next = useRef(1)
  const { nameOf, avatarOf, isContact } = people
  const typedAmount = useTypedAmountText()
  // The composer waits on a /request until it is sent or not; leaving the chat answers "not sent".
  const answer = useRef<((sent: boolean) => void) | null>(null)
  const settle = (sent: boolean) => {
    const done = answer.current
    answer.current = null
    done?.(sent)
  }
  useEffect(() => () => settle(false), [])

  const add = useCallback((make: (id: number) => Local): number => {
    const id = next.current++
    setLocals(list => pushResponse(list, make(id)))
    return id
  }, [])
  const patch = useCallback((id: number, change: (l: Local) => Local) => setLocals(list => list.map(l => (l.id === id ? change(l) : l))), [])
  const dismiss = useCallback((id: number) => setLocals(list => list.filter(l => l.id !== id)), [])

  const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })
  const say = (text: string) => add(id => ({ id, kind: 'error', text }))
  /** Says why a command can't run, and keeps the draft. */
  const refuse = (text: string): { handled: false } => {
    say(text)
    return { handled: false }
  }
  const errorText = (e: CommandError, verb: string): string => {
    switch (e.error) {
      case 'unsupported': return e.status === 'declined' ? t('msg_cmd_err_declined', { verb: `/${e.verb}` }) : e.status === 'reserved' ? t('msg_cmd_err_reserved', { verb: `/${e.verb}` }) : t('msg_cmd_err_unknown', { verb: `/${e.verb}` })
      case 'recipient': return e.typed ? t('msg_cmd_err_recipient', { typed: e.typed.replace(/^<@(0[23][0-9a-f]{4}).*>$/i, '@$1…') }) : t('msg_cmd_err_recipient_none')
      case 'amount': return t('msg_cmd_err_amount')
      case 'decimals': return t('msg_cmd_err_decimals')
      case 'bind': return verb === 'cancel' ? t('msg_cmd_err_bind_cancel') : t('msg_cmd_err_bind_tip')
      case 'extra': return t('msg_cmd_err_extra', { verb: `/${e.verb}` })
    }
  }

  /**
   * Satoshis for an amount. Fiat is converted at a rate that is live (or recent), never the app's
   * built-in fallback; without one the command is refused, in plain words.
   */
  const satsFor = async (amount: Amount): Promise<number | undefined> => {
    if ('sats' in amount) return amount.sats
    const perUnit = await loadSatsPerUnit(amount.fiat.currency, appRateDeps)
    const sats = satsOf(amount, () => perUnit)
    if (sats === undefined) say(t('msg_cmd_err_rate', { currency: amount.fiat.currency }))
    return sats
  }

  /** Opens the Pay screen filled in; false when it can't (said why). */
  const pay = async (person: string, amount: Amount, memo: string | undefined, label: string): Promise<boolean> => {
    if (person === me) {
      say(t('msg_cmd_err_self'))
      return false
    }
    const sats = await satsFor(amount)
    if (sats === undefined || !chat) return false
    payInChat(chat.id, person, { verb: 'pay', memo, label, amount, expectedSats: sats })
    router.push({ pathname: '/pay', params: payParams(person, sats, memo) })
    return true
  }

  /** A /tip on a message (from its menu): its sender, 100 sats unless told otherwise; the Pay screen confirms. */
  const tip = async (m: ChatMessage, amount?: Amount): Promise<boolean> => {
    if (m.person === me) {
      say(t('msg_cmd_err_self'))
      return false
    }
    const a: Amount = amount ?? { sats: DEFAULT_TIP_SATS }
    const sats = await satsFor(a)
    if (sats === undefined || !chat) return false
    payInChat(chat.id, m.person, { verb: 'tip', bound: m.id, amount: a, expectedSats: sats })
    router.push({ pathname: '/pay', params: { identityKey: m.person, sats: String(sats) } })
    return true
  }

  /** Pay a request: its sender, its amount, filled in; the card that follows carries `for`. */
  const payRequest = (m: ChatMessage) => {
    if (!m.request || !chat) return
    // Paid from this phone already, its card maybe not in the chat yet: paying again would pay twice.
    if (requestPaidHere(chat.id, m.id)) {
      showToast(t('msg_err_request_paid'), { type: 'info' })
      return
    }
    payInChat(chat.id, m.person, { for: m.id, memo: m.request.memo, expectedSats: m.request.sats })
    router.push({ pathname: '/pay', params: payParams(m.person, m.request.sats, m.request.memo) })
  }

  /** Withdraws a request of yours; false when it couldn't (said why). */
  const cancelRequest = async (m: Pick<ChatMessage, 'id'>): Promise<boolean> => {
    if (!messenger || !chat) return false
    try {
      await messenger.cancelRequest(chat.id, m.id)
      showToast(t('msg_cmd_request_cancelled'), { type: 'success' })
      return true
    } catch (error) {
      fail(error)
      return false
    }
  }

  const whois = (person: string) => {
    if (!messenger) return
    const base: WhoisData = {
      person,
      name: nameOf(person),
      avatar: avatarOf(person),
      loading: true,
      contact: isContact(person),
      chosen: messenger.chosenNameOf(person),
      devices: messenger.devicesOf(person).length,
      agent: isAgent(x => messenger.devicesOf(x), person, me)
    }
    const id = add(i => ({ id: i, kind: 'whois', data: base }))
    const wallet = managers?.permissionsManager as unknown as WalletInterface | undefined
    const client = wallet ? makeIdentityClient(wallet, adminOriginator) : undefined
    const done = (certified?: WhoisData['certified']) => patch(id, l => (l.kind === 'whois' ? { ...l, data: { ...l.data, loading: false, certified } } : l))
    if (!client) return done()
    // the overlay gets 4 seconds; a lookup that fails or takes longer finishes with what the phone knows
    void withTimeout(resolveIdentity(client, person), 4000).then(
      ([, identity]) => done(identity?.name ? { name: identity.name, certifier: identity.badgeLabel || undefined } : undefined),
      () => done()
    )
  }

  const standing = () => {
    if (!messenger) return
    const nowIso = new Date().toISOString()
    const links = snapshot.chats.filter(c => c.kind === 'workspace').flatMap(w => workingLinks(w.links, me, nowIso)).length
    // open requests across every chat, newest first, each linking to its chat
    const requests = messenger.openRequests().map(r => ({ chat: r.chat, id: r.id, sats: r.sats, to: nameOf(r.to), memo: r.memo, where: chatTitleOf(r.chat) }))
    const id = add(i => ({ id: i, kind: 'standing', data: { apps: [], requests, links, loading: !!grantManager } }))
    const set = (apps: StandingData['apps']) => patch(id, l => (l.kind === 'standing' ? { ...l, data: { ...l.data, apps, loading: false } } : l))
    if (!grantManager) return
    void readWalletGrants(grantManager).then(
      sites => set(sites.filter(s => s.spendingLimit !== undefined).map(s => ({ host: s.displayHost, limit: s.spendingLimit }))),
      () => set([])
    )
  }
  const chatTitleOf = (id: string): string => {
    const c = snapshot.chats.find(x => x.id === id)
    return c ? chatTitle(c, nameOf, t('msg_just_you')) : ''
  }

  /**
   * What to do with what was typed: `{ send }` is a message to send; `{ handled: true }` was a command
   * that ran (the draft can go); `{ handled: false }` was refused or not sent (the draft stays).
   */
  const interpret = async (typed: string, opts: { parent?: ChatMessage } = {}): Promise<{ send: string } | { handled: boolean }> => {
    const input = readInput(typed)
    if (input.kind === 'chat') return { send: input.text }
    const ctx = { people: mentionable, contacts: contacts.map(c => ({ identityKey: c.identityKey, name: c.name })) }
    // The message a command applies to: in a thread, its parent (a /tip pays its author); /cancel in a chat
    // takes the one open request of yours there, if there is exactly one.
    const open = messenger && chat ? messenger.openRequests().filter(r => r.chat === chat.id) : []
    const bound = input.verb === 'cancel' ? (open.length === 1 ? { id: open[0].id } : undefined) : input.verb === 'tip' && opts.parent ? { id: opts.parent.id } : undefined
    const cmd = parseCommand(input, token => resolveRecipient(token, ctx), bound)
    if ('error' in cmd) return refuse(errorText(cmd, input.verb))
    const labelOf = (token: string, person: string) => recipientLabel(/^<@|^0[23]/.test(token) ? nameOf(person) : token.replace(/^@/, ''))
    switch (cmd.verb) {
      case 'help': {
        if (cmd.topic && !helpTopic(cmd.topic)) return refuse(t('msg_cmd_err_unknown', { verb: `/${cmd.topic}` }))
        add(id => ({ id, kind: 'help', topic: cmd.topic }))
        break
      }
      case 'whois': whois(cmd.who.person); break
      case 'standing': standing(); break
      case 'pay': return { handled: await pay(cmd.to.person, cmd.amount, cmd.memo, labelOf(cmd.to.typed, cmd.to.person)) }
      case 'request': {
        const to = cmd.to.person
        if (to === me) return refuse(t('msg_cmd_err_self'))
        // a request goes to someone in this chat (a contact elsewhere would never see it here)
        if (!chat?.persons.includes(to)) return refuse(t('msg_cmd_err_not_here', { name: nameOf(to) }))
        const sats = await satsFor(cmd.amount)
        if (sats === undefined) return { handled: false }
        // It moves nothing, but it asks someone for money: one look first. The draft goes only once it is sent.
        settle(false)
        return { handled: await new Promise<boolean>(resolve => {
          answer.current = resolve
          setPending({ to, label: labelOf(cmd.to.typed, to), name: nameOf(to), sats, amount: cmd.amount, memo: cmd.memo })
        }) }
      }
      case 'cancel': return { handled: open[0] ? await cancelRequest({ id: open[0].id }) : false }
      case 'tip': return { handled: opts.parent ? await tip(opts.parent, cmd.amount) : false }
    }
    return { handled: true }
  }

  const askForPayment = async () => {
    if (!pending || !messenger || !chat || busy || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      const fiat = 'fiat' in pending.amount ? pending.amount.fiat : undefined
      // The sheet may have been open a while: a fiat amount is worked out again at today's rate. If it moved,
      // the sheet shows the new figure and nothing is sent until it is confirmed again; with no usable rate, it isn't sent.
      if (fiat) {
        const fresh = await satsFor(pending.amount)
        if (fresh === undefined) {
          notNow()
          return
        }
        if (fresh !== pending.sats) {
          setPending({ ...pending, sats: fresh })
          return
        }
      }
      await messenger.sendRequest(chat.id, { sats: pending.sats, to: pending.to, ...(pending.memo ? { memo: pending.memo } : {}), ...(fiat ? { fiat } : {}) }, commandLine('request', [pending.label, amountLine(pending.amount, pending.sats), pending.memo]))
      setPending(null)
      settle(true)
    } catch (error) {
      fail(error)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const notNow = () => {
    setPending(null)
    settle(false)
  }
  const element = (
    <Sheet visible={!!pending} onClose={notNow} title={t('msg_cmd_request_title')} description={pending ? t('msg_cmd_request_body', { name: pending.name, amount: typedAmount(pending.sats, 'fiat' in pending.amount ? pending.amount.fiat : undefined) }) : undefined} fitContent>
      <View style={styles.sheet}>
        {!!pending?.memo && <Text style={[typography.subhead, { color: colors.textPrimary, textAlign: 'center' }]} maxFontSizeMultiplier={1.6}>{pending.memo}</Text>}
        <View style={styles.buttons}>
          <Button label={t('msg_cancel')} variant="secondary" onPress={notNow} style={{ flex: 1 }} />
          <Button label={t('msg_cmd_ask')} haptic="tap" onPress={() => void askForPayment()} loading={busy} style={{ flex: 1 }} />
        </View>
      </View>
    </Sheet>
  )

  const responses = locals.map(l => {
    const off = () => dismiss(l.id)
    switch (l.kind) {
      case 'help': return <HelpCard key={l.id} topic={l.topic} onDismiss={off} />
      case 'error': return <ErrorCard key={l.id} text={l.text} onDismiss={off} />
      case 'whois': return <WhoisCard key={l.id} data={l.data} onDismiss={off} onCopy={() => void Clipboard.setStringAsync(l.data.person).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {})} onAddContact={() => router.push(addContactRoute(l.data.person, people.suggestedName?.(l.data.person) ?? ''))} />
      case 'standing': return <StandingCard key={l.id} data={l.data} onDismiss={off} />
    }
  })

  return { interpret, tip, payRequest, cancelRequest, responses: locals.length ? <View>{responses}</View> : null, element }
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.sm }
})
