/**
 * Actions shared by the channel menu, the details screens and the lists: mute, archive and leave
 * with the same confirmations and words everywhere.
 */
import { router } from 'expo-router'
import type { TFunction } from 'i18next'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { confirmDestructive } from './menus'
import type { ChatSummary, Messenger } from './core/messenger'
import { friendlyError } from './errors'

const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })

export const toMessages = () => router.dismissTo('/wallet/messages')

export function toggleMute(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'muted'>) {
  void messenger.setMuted(chat.id, !chat.muted).catch(fail)
}

export function confirmArchive(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'name' | 'x'>, t: TFunction) {
  const archived = !!chat.x?.archived
  if (archived) {
    void messenger.updateSpace(chat.id, { archived: false }).catch(fail)
    return
  }
  confirmDestructive({
    title: t('msg_archive_title', { name: `#${chat.name}` }),
    message: t('msg_archive_confirm'),
    action: t('msg_archive_channel'),
    onConfirm: () => void messenger.updateSpace(chat.id, { archived: true }).catch(fail)
  })
}

export function confirmLeaveChannel(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'name'>, t: TFunction) {
  confirmDestructive({
    title: t('msg_leave_channel_title', { name: `#${chat.name}` }),
    message: t('msg_leave_channel_confirm'),
    action: t('msg_leave_channel'),
    onConfirm: () => void messenger.leave(chat.id).then(toMessages).catch(fail)
  })
}

export function confirmLeaveWorkspace(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'name'>, t: TFunction) {
  confirmDestructive({
    title: t('msg_leave_workspace_title', { workspace: chat.name ?? '' }),
    message: t('msg_leave_workspace_confirm'),
    action: t('msg_leave_workspace'),
    onConfirm: () => void messenger.leave(chat.id).then(toMessages).catch(fail)
  })
}
