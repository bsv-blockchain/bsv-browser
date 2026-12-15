#!/usr/bin/env node
/**
 * Writes SHARED.sha256 for the Messages core that the desktop app and the phone app share
 * (messenger.ts and the files it is built from). The same script lives in both repos, and the
 * two lists must be identical: a test in each repo fails when a listed file doesn't match.
 *
 *   node scripts/messaging-core-hash.mjs          writes the list
 *   node scripts/messaging-core-hash.mjs --check  only checks it (exit 1 when it differs)
 *
 * Desktop: src/lib/services/messaging/   Phone: components/wallet/messages/core/
 * Line endings are ignored (CRLF counts as LF), so a checkout setting can't change a hash.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SHARED_FILES = [
  'commands', 'device', 'deviceTransport', 'emoji', 'emojiData', 'format', 'history', 'kv', 'link',
  'lobby', 'mailbox', 'managedInvitations', 'messenger', 'seal', 'shelf', 'spaces', 'transcript',
].map(name => `${name}.ts`)

const CORE_DIRS = ['src/lib/services/messaging', 'components/wallet/messages/core']

export const hashOf = (file) => createHash('sha256').update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')

export function coreDir (root) {
  return CORE_DIRS.map(d => path.join(root, d)).find(d => existsSync(path.join(d, 'messenger.ts')))
}

export function listing (dir) {
  return SHARED_FILES.map(name => `${hashOf(path.join(dir, name))}  ${name}`).join('\n') + '\n'
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const dir = coreDir(root)
  if (!dir) { console.error('No Messages core found here.'); process.exit(1) }
  const target = path.join(dir, 'SHARED.sha256')
  const next = listing(dir)
  if (process.argv.includes('--check')) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : ''
    if (current !== next) { console.error(`${path.relative(root, target)} is out of date: run node scripts/messaging-core-hash.mjs`); process.exit(1) }
    console.log('Messages core hashes match.')
  } else {
    writeFileSync(target, next)
    console.log(`Wrote ${path.relative(root, target)} (${SHARED_FILES.length} files).`)
  }
}
