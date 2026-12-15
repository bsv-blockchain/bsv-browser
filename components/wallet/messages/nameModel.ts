/**
 * Names for people who haven't given one, and what kind each shown name is. Pure (no React).
 *
 * A generated name comes from the same seed as the person's sigil (their face): the @p the sigil
 * draws, "~haczod-sitlet", written as "Haczod Sitlet". So the name and the face always agree, and
 * the desktop app makes the same name from the same identifier. Tested in __tests__/messagesNames.test.ts.
 */
import { sigilPointOf } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'
import { lookAlikeKey } from './commandModel'
import { isPatpPair } from './patpSyllables'
import { pickName, type NameSources } from './spaceModel'

/** Where the name shown for someone comes from: your contact, a certificate, themselves, or their identifier. */
export type NameKind = 'contact' | 'certified' | 'chosen' | 'generated'

const made = new Map<string, string>()

/** "Haczod Sitlet": the sigil's @p without the "~", each word capitalised. The same identifier always gives the same name. */
export function generatedName(identityKey: string): string {
  let name = made.get(identityKey)
  if (name === undefined) {
    name = sigilPointOf({ kind: 'identityKey', value: identityKey })
      .replace(/^~/, '')
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
    if (made.size > 5000) made.clear()
    made.set(identityKey, name)
  }
  return name
}

/** Whether a name has the shape of a generated one (two @p words), ignoring case, look-alike letters, spaces, hyphens and a leading "~". */
export const looksGenerated = (name: string): boolean => isPatpPair(lookAlikeKey(name))

/** Which kind of name is shown, in the order names are picked: a contact's, a certified one, the one they chose, else a generated one. */
export function nameKindOf(sources: NameSources): NameKind {
  if (sources.contact?.trim()) return 'contact'
  if (sources.overlay?.trim()) return 'certified'
  if (sources.chosen?.trim()) return 'chosen'
  return 'generated'
}

/** The name shown for someone and its kind, before any identifier excerpt: contact, certified, chosen, else generated. */
export function personName(identityKey: string, sources: NameSources): { name: string; kind: NameKind } {
  const kind = nameKindOf(sources)
  return { name: kind === 'generated' ? generatedName(identityKey) : pickName(sources, ''), kind }
}
