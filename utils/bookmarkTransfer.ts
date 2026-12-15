/**
 * Export bookmarks to a bookmarks.html (opens the share sheet) and import one
 * picked from Files. The file format lives in utils/bookmarkHtml.ts.
 *
 * Not utils/exportDataToFile.ts: its download handler is a DOM <a download>
 * that only works on web. This follows utils/webview/downloadHandler.ts
 * (expo-file-system File + expo-sharing) instead.
 */
import { File, Paths } from 'expo-file-system'
import { shareAsync, isAvailableAsync } from 'expo-sharing'
import { getDocumentAsync } from 'expo-document-picker'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'
import bookmarkStore from '@/stores/BookmarkStore'
import { parseBookmarksHtml, serializeBookmarksHtml } from '@/utils/bookmarkHtml'

/** Larger than any real bookmarks file; stops a mis-picked video being read into memory. */
const MAX_IMPORT_BYTES = 20 * 1024 * 1024

export async function exportBookmarks(): Promise<void> {
  const t = i18n.t.bind(i18n)
  const list = bookmarkStore.bookmarks
  if (!list.length) {
    showToast(t('bookmarks_export_empty'))
    return
  }
  try {
    const day = new Date().toISOString().slice(0, 10)
    const file = new File(Paths.cache, `bsv-browser-bookmarks-${day}.html`)
    if (file.exists) file.delete()
    file.create()
    file.write(serializeBookmarksHtml(list))
    if (!(await isAvailableAsync())) throw new Error('sharing unavailable')
    await shareAsync(file.uri, { mimeType: 'text/html', UTI: 'public.html', dialogTitle: t('bookmarks_export') })
  } catch (e) {
    console.warn('[Bookmarks] export failed:', e)
    showToast(t('bookmarks_export_failed'), { type: 'error' })
  }
}

export async function importBookmarks(): Promise<void> {
  const t = i18n.t.bind(i18n)
  let text: string
  try {
    const picked = await getDocumentAsync({
      type: ['text/html', 'application/xhtml+xml'],
      copyToCacheDirectory: true,
      multiple: false
    })
    if (picked.canceled || !picked.assets?.length) return
    const asset = picked.assets[0]
    if (asset.size && asset.size > MAX_IMPORT_BYTES) {
      showToast(t('bookmarks_import_failed'), { type: 'error' })
      return
    }
    text = await new File(asset.uri).text()
  } catch (e) {
    console.warn('[Bookmarks] import failed:', e)
    showToast(t('bookmarks_import_failed'), { type: 'error' })
    return
  }

  const parsed = parseBookmarksHtml(text)
  if (!parsed.length) {
    showToast(t('bookmarks_import_none'), { type: 'error' })
    return
  }
  const count = bookmarkStore.importBookmarks(parsed)
  showToast(count ? t('bookmarks_imported', { count }) : t('bookmarks_import_all_saved'), { type: 'success' })
}
