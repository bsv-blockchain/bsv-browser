import { File, Directory, Paths } from 'expo-file-system'
import { BROWSER_UA } from '@/shared/userAgents'
import { shareAsync } from 'expo-sharing'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'
import downloadsStore, { type DownloadRecord } from '@/stores/downloadsStore'
import tabStore from '@/stores/TabStore'

const DOWNLOADS_DIR = 'downloads'

function deriveFilename(url?: string, suggestedName?: string, mimeType?: string): string {
  if (suggestedName) return suggestedName

  if (url) {
    try {
      const pathname = new URL(url).pathname
      const lastSegment = pathname.split('/').pop()
      if (lastSegment && lastSegment.includes('.')) return decodeURIComponent(lastSegment)
    } catch {}
  }

  const extMap: Record<string, string> = {
    'application/pdf': 'download.pdf',
    'image/png': 'download.png',
    'image/jpeg': 'download.jpg',
    'image/gif': 'download.gif',
    'image/webp': 'download.webp',
    'image/svg+xml': 'download.svg',
    'text/csv': 'download.csv',
    'text/plain': 'download.txt',
    'text/html': 'download.html',
    'application/json': 'download.json',
    'application/zip': 'download.zip',
    'application/x-tar': 'download.tar',
    'application/gzip': 'download.gz',
    'audio/mpeg': 'download.mp3',
    'video/mp4': 'download.mp4',
    'application/octet-stream': 'download.bin'
  }

  if (mimeType && extMap[mimeType]) return extMap[mimeType]

  return 'download'
}

/** Kept downloads: Documents/Downloads, also visible in the Files app (On My iPhone › BSV Browser). */
function getDownloadsDir(): Directory {
  return new Directory(Paths.document, 'Downloads')
}

/** The temporary folder older versions used; emptied at launch. */
export function cleanupDownloadsCache(): void {
  try {
    const dir = new Directory(Paths.cache, DOWNLOADS_DIR)
    if (dir.exists) dir.delete()
  } catch {}
}

/** A name that doesn't overwrite an earlier download: "report.pdf" → "report (2).pdf". */
function uniqueFile(dir: Directory, name: string): File {
  let file = new File(dir, name)
  if (!file.exists) return file
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let n = 2; n < 1000; n++) {
    file = new File(dir, `${base} (${n})${ext}`)
    if (!file.exists) return file
  }
  return new File(dir, `${base} (${Date.now()})${ext}`)
}

/** Open a kept file: Quick Look / the share sheet on iOS, the app chooser on Android. */
export async function openDownload(record: DownloadRecord): Promise<void> {
  try {
    await shareAsync(record.uri, { mimeType: record.mimeType || undefined, dialogTitle: record.name })
  } catch (e) {
    console.warn('[Download] open failed:', e)
  }
}

export function deleteDownload(record: DownloadRecord): void {
  try {
    const file = new File(record.uri)
    if (file.exists) file.delete()
  } catch {}
  downloadsStore.remove(record.id)
}

/**
 * Remove a download from the list now and delete its file a few seconds later,
 * unless the person taps Undo on the toast first.
 */
export function deleteDownloadWithUndo(record: DownloadRecord): void {
  downloadsStore.remove(record.id)
  const timer = setTimeout(() => {
    try {
      const file = new File(record.uri)
      if (file.exists) file.delete()
    } catch {}
  }, 7000)
  showToast(i18n.t('download_deleted'), {
    action: {
      label: i18n.t('undo'),
      onPress: () => {
        clearTimeout(timer)
        downloadsStore.restore(record)
      }
    }
  })
}

function keep(file: File, mimeType?: string) {
  const record: DownloadRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name,
    uri: file.uri,
    mimeType,
    size: file.size ?? undefined,
    source: tabStore.activeTab?.url,
    at: Date.now()
  }
  downloadsStore.add(record)
  showToast(i18n.t('download_done', { name: record.name }), {
    type: 'success',
    action: { label: i18n.t('action_open'), onPress: () => void openDownload(record) }
  })
}

export async function handleUrlDownload(url: string, mimeType?: string, filename?: string): Promise<void> {
  const dir = getDownloadsDir()
  if (!dir.exists) dir.create({ intermediates: true })
  const dest = uniqueFile(dir, deriveFilename(url, filename, mimeType))
  try {
    showToast(i18n.t('download_started', { name: dest.name }))
    // send what the browser would: many servers refuse a bare request (403)
    const page = tabStore.activeTab?.url
    const headers: Record<string, string> = { 'User-Agent': BROWSER_UA }
    if (page?.startsWith('https://') || (page?.startsWith('http://') && url.startsWith('http://')))
      headers.Referer = page
    const file = await File.downloadFileAsync(url, dest, { idempotent: true, headers })
    keep(file, mimeType)
  } catch (e) {
    console.warn('[Download] URL download failed:', e)
    showToast(i18n.t('download_failed'), { type: 'error' })
  }
}

export async function handleBase64Download(base64: string, mimeType: string, filename?: string): Promise<void> {
  const dir = getDownloadsDir()
  if (!dir.exists) dir.create({ intermediates: true })
  const file = uniqueFile(dir, deriveFilename(undefined, filename, mimeType))
  try {
    file.create({ overwrite: true })
    file.write(base64, { encoding: 'base64' })
    keep(file, mimeType)
  } catch (e) {
    console.warn('[Download] Base64 download failed:', e)
    showToast(i18n.t('download_failed'), { type: 'error' })
  }
}
