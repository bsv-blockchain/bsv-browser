/**
 * The text file "Save" writes from the recovery phrase screen. Plain text on
 * purpose: it opens anywhere, prints anywhere, and survives any file system.
 * It is laid out like the printed key slices (utils/brand.ts): the app's name,
 * a warning, the words numbered in two columns, then the same words on one
 * line so they can be pasted into Import wallet as they are.
 */
import { BRAND_NAME } from '@/utils/brand'

const RULE = '─'.repeat(52)

function pad(n: number, width: number): string {
  return String(n).padStart(width, ' ')
}

/** "1  illegal      7  window" rows: first half down the left, second half down the right. */
function wordColumns(words: string[]): string[] {
  const half = Math.ceil(words.length / 2)
  const numWidth = String(words.length).length
  const leftWidth = Math.max(...words.slice(0, half).map(w => w.length)) + 6
  const rows: string[] = []
  for (let i = 0; i < half; i++) {
    const left = `${pad(i + 1, numWidth)}  ${words[i]}`
    const right = words[i + half] !== undefined ? `${pad(i + half + 1, numWidth)}  ${words[i + half]}` : ''
    rows.push(`   ${left.padEnd(leftWidth + numWidth, ' ')}${right}`.trimEnd())
  }
  return rows
}

export interface RecoveryDocumentInput {
  /** the twelve words, or a 64-character hex private key */
  value: string
  kind: 'phrase' | 'key'
  savedAt?: Date
}

export function recoveryDocument({ value, kind, savedAt = new Date() }: RecoveryDocumentInput): string {
  const date = savedAt.toISOString().split('T')[0]
  const title = kind === 'phrase' ? 'Recovery phrase' : 'Recovery key'
  const lines = [
    `${BRAND_NAME} · ${title}`,
    `Saved ${date}`,
    RULE,
    '',
    'KEEP THIS FILE SECRET.',
    `Anyone who has ${kind === 'phrase' ? 'these words' : 'this key'} can restore your wallet and spend your money.`,
    ''
  ]
  if (kind === 'phrase') {
    const words = value.trim().split(/\s+/)
    lines.push(`Your ${words.length} words, in order:`, '', ...wordColumns(words), '', 'The same words on one line, to paste into Import wallet:', '', value.trim())
  } else {
    lines.push('Your private key:', '', value.trim())
  }
  lines.push(
    '',
    RULE,
    'How to recover',
    `  1. Open ${BRAND_NAME} and choose Import wallet.`,
    `  2. Enter ${kind === 'phrase' ? 'the words in order' : 'the key'}.`,
    '  3. Your wallet comes back on the new phone.',
    '',
    'Keep this file offline: on paper or a USB stick, not in email,',
    'chat or cloud storage. Never share it, not even with support.',
    ''
  )
  return lines.join('\n')
}

/** bsv-browser-recovery-phrase-2026-12-07-185512.txt */
export function recoveryFileName(kind: 'phrase' | 'key', savedAt = new Date()): string {
  const [date, time] = savedAt.toISOString().split('T')
  const stamp = `${date}-${time.slice(0, 8).replace(/:/g, '')}`
  return `bsv-browser-recovery-${kind}-${stamp}.txt`
}
