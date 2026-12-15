/**
 * The menu for a long-pressed link or image in a page (Android; iOS keeps the
 * system link preview). Links: open in a new or private tab, copy, share.
 * Images: open, copy their address, save to Downloads.
 */
import i18n from '@/context/i18n/browserTranslations'
import { linkActions, showActionMenu, type MenuAction } from '@/components/browser/ActionMenu'
import { handleBase64Download, handleUrlDownload } from '@/utils/webview/downloadHandler'

export function showLinkMenu(
  target: { href: string | null; src: string | null; text: string },
  openTab: (url: string, isPrivate: boolean) => void
) {
  const t = i18n.t.bind(i18n)
  const { href, src, text } = target
  if (!href && !src) return
  const imageIsData = !!src && src.startsWith('data:')

  const actions: MenuAction[] = []
  if (href) {
    actions.push(
      {
        key: 'newtab',
        label: t('action_open_new_tab'),
        icon: 'add-circle-outline',
        onPress: () => openTab(href, false)
      },
      {
        key: 'private',
        label: t('action_open_private_tab'),
        icon: 'eye-off-outline',
        onPress: () => openTab(href, true)
      },
      ...linkActions(href)
    )
  }
  if (src) {
    if (!href && !imageIsData) {
      actions.push(
        { key: 'openimg', label: t('action_open_image'), icon: 'image-outline', onPress: () => openTab(src, false) },
        ...linkActions(src)
          .filter(a => a.key === 'copy')
          .map(a => ({ ...a, key: 'copyimg', label: t('action_copy_image_link') }))
      )
    }
    actions.push({
      key: 'saveimg',
      label: t('action_save_image'),
      icon: 'download-outline',
      onPress: () => {
        const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(src)
        if (m) void handleBase64Download(m[2], m[1])
        else void handleUrlDownload(src)
      }
    })
  }

  // the link's words over its address; with no words, the address alone
  const address = href ?? (imageIsData ? null : src)
  const title = text || address || t('action_save_image')
  showActionMenu({ title, subtitle: text && address ? address : undefined, actions })
}
