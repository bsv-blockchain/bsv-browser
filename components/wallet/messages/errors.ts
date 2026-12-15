/**
 * Errors from the messaging core, in the app's words. The core (shared with desktop and the CLI)
 * throws plain English; here each known one becomes a translated line, and anything else a plain
 * "That didn't work. Try again." (the original goes to the console for whoever is debugging). The
 * same list as desktop's src/lib/pages/Dashboard/Messages/errors.ts.
 */
import i18next from 'i18next'

const KNOWN: Array<[RegExp, string, ((m: RegExpExecArray) => Record<string, string>)?]> = [
  [/^#(.+) already exists$/, 'msg_err_channel_taken', m => ({ name: m[1] })],
  [/^A chat can have up to \d+ pins$/, 'msg_err_pins_full'],
  [/^Ask for a whole number of satoshis$/, 'msg_cmd_err_amount'],
  [/^Give (it|the channel|the workspace) a name$/, 'msg_err_name_missing'],
  [/^Keep at least one admin$/, 'msg_err_keep_admin'],
  [/^Leave instead$/, 'msg_err_leave_instead'],
  [/^Not in this workspace$/, 'msg_err_not_in_ws'],
  [/^Only a payment request you sent can be cancelled$/, 'msg_cmd_err_not_request'],
  [/^Only admins can (change this|remove people)$/, 'msg_err_admins_only'],
  [/^Only admins can let back in someone an admin removed$/, 'msg_err_admin_removed'],
  [/^Only its sender or an admin can remove a message$/, 'msg_err_remove_message'],
  [/^Only who made the link, or an admin, can stop it$/, 'msg_err_stop_link'],
  [/^Only who started this chat can turn it into a channel$/, 'msg_err_convert'],
  [/^Only your own messages can be edited$/, 'msg_err_edit_own'],
  [/^Pick someone to message$/, 'msg_err_pick_someone'],
  [/^Remove its owner instead$/, 'msg_err_remove_owner'],
  [/^This channel is archived$/, 'msg_archived_banner'],
  [/^This channel isn't open to join$/, 'msg_err_channel_closed'],
  [/^This (chat|workspace) is still being set up$/, 'msg_err_setting_up'],
  [/^This invite link isn't valid$/, 'msg_join_invalid'],
  [/^This request has been paid$/, 'msg_err_request_paid'],
  [/^You can't ask yourself to pay$/, 'msg_cmd_err_self']
]

/** The translation key (and values) for a core error's message, or undefined when it isn't one we know. */
export function errorKey(message: string): { key: string; values?: Record<string, string> } | undefined {
  for (const [re, key, values] of KNOWN) {
    const m = re.exec(message.trim())
    if (m) return { key, ...(values ? { values: values(m) } : {}) }
  }
  return undefined
}

/** What a toast says for an error: its known wording, else `fallback` (or "That didn't work. Try again."). */
export function friendlyError(error: unknown, fallback = 'msg_err_generic'): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const known = errorKey(message)
  if (known) return i18next.t(known.key, known.values)
  if (message) console.warn('[Messages]', message.slice(0, 300))
  return i18next.t(fallback)
}
