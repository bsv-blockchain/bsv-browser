/** How long this device keeps old messages: the options, and applying one (with a warning when it deletes). */
import type { TFunction } from 'i18next'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { confirmDestructive } from './menus'
import type { Messenger } from './core/messenger'
import { friendlyError } from './errors'

export const keepOptions = (t: TFunction): { days: number | null; label: string }[] => [
  { days: null, label: t('msg_keep_forever') },
  { days: 365, label: t('msg_keep_year') },
  { days: 30, label: t('msg_keep_month') }
]

export function setKeep(messenger: Messenger | null, t: TFunction, keeping: number | null, days: number | null, label: string) {
  if (!messenger || days === keeping) return
  const apply = () => void messenger.setRetention(days).catch(error => showToast(friendlyError(error), { type: 'error' }))
  // Shortening removes messages now; lengthening or "Forever" removes nothing.
  const shortens = days !== null && (keeping === null || days < keeping)
  if (!shortens) return apply()
  confirmDestructive({ title: t('msg_keep_confirm_title'), message: t('msg_keep_confirm_body', { period: label }), action: t('msg_keep_confirm_action'), onConfirm: apply })
}
