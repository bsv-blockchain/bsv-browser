/**
 * Actions shared by the channel menu, the details screens and the lists: mute, archive and leave
 * with the same confirmations and words everywhere.
 */
import { useCallback } from 'react'
import { Alert } from 'react-native'
import { router, useRootNavigationState } from 'expo-router'
import type { TFunction } from 'i18next'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { confirmDestructive } from './menus'
import type { ChatSummary, Messenger } from './core/messenger'
import { friendlyError } from './errors'

const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })

export const toMessages = () => router.dismissTo('/wallet/messages')

/**
 * Closes the Messages screens open above the wallet (a chat, its details, workspace settings), back
 * to the wallet's Messages tab, by counting them in the root stack. `dismissTo('/wallet/messages')`
 * can't be used for this: the wallet screen is singular, so "pop to" didn't find it, and leaving a
 * workspace from its settings closed the wallet underneath instead, leaving the settings on screen.
 * On the Messages tab itself it does nothing; with no wallet underneath (opened from a link) it
 * goes to Messages.
 */
export function useBackToMessages(): () => void {
  const state = useRootNavigationState()
  return useCallback(() => {
    const names = (state?.routes ?? []).map(r => r.name)
    const wallet = names.lastIndexOf('wallet')
    if (wallet < 0) { router.replace('/wallet/messages'); return }
    const above = names.length - 1 - wallet
    if (above > 0) router.dismiss(above)
  }, [state])
}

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

export function confirmLeaveChannel(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'name'>, t: TFunction, after?: () => void) {
  confirmDestructive({
    title: t('msg_leave_channel_title', { name: `#${chat.name}` }),
    message: t('msg_leave_channel_confirm'),
    action: t('msg_leave_channel'),
    onConfirm: () => void messenger.leave(chat.id).then(() => after?.()).catch(fail)
  })
}

export function confirmLeaveWorkspace(messenger: Messenger, chat: Pick<ChatSummary, 'id' | 'name'>, t: TFunction, after?: () => void) {
  // The only admin, with others still in it: hand over first (to Members, where admins are made).
  if (messenger.soleAdmin(chat.id)) {
    Alert.alert(t('msg_ws_sole_admin_title'), t('msg_ws_sole_admin_body', { workspace: chat.name ?? '' }), [
      { text: t('msg_cancel'), style: 'cancel' },
      { text: t('msg_ws_sole_admin_action'), onPress: () => router.push({ pathname: '/messages/members', params: { chat: chat.id } }) }
    ])
    return
  }
  // Nobody else in it: deleted (from all this profile's devices), not left
  if (messenger.canDeleteWorkspace(chat.id)) {
    confirmDestructive({
      title: t('msg_delete_workspace_title', { workspace: chat.name ?? '' }),
      message: t('msg_delete_workspace_confirm'),
      action: t('msg_delete_workspace'),
      onConfirm: () =>
        void messenger
          .deleteWorkspace(chat.id)
          .then(() => {
            showToast(t('msg_workspace_deleted', { workspace: chat.name ?? '' }), { type: 'success' })
            after?.()
          })
          .catch(fail)
    })
    return
  }
  confirmDestructive({
    title: t('msg_leave_workspace_title', { workspace: chat.name ?? '' }),
    message: t('msg_leave_workspace_confirm'),
    action: t('msg_leave_workspace'),
    onConfirm: () => void messenger.leave(chat.id).then(() => after?.()).catch(fail)
  })
}
