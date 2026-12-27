import { identonym, personLabel, chosenName, groupedIdentifier } from '@bsv/expo-wallet-toolbox/core/pay/identityDisplay'
import { sigilPointOf, counterpartyHue } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'

describe('BSV Design Guide v1 identity labels', () => {
  const examples = [
    ['0366ef25ae5f614c870da7ed6a601bc03a32f910015752306414bfdbc1afe9f579', '~sapdyl-tidtyc'],
    ['0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', '~hacleb-difmec'],
    ['02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5', '~moglut-timler']
  ]
  it.each(examples)('derives matching words and icon from %s', (key, expected) => {
    expect(identonym(key.toUpperCase())).toBe(expected)
    expect(sigilPointOf({ kind: 'identityKey', value: key })).toBe(expected)
    expect(counterpartyHue({ kind: 'identityKey', value: key })).toBe(220)
  })
  it('keeps the first and last eight digits and prefers local names', () => {
    const [key, name] = examples[0]
    expect(groupedIdentifier(key)).toBe('0366 ef25 … afe9 f579')
    expect(personLabel(key, ' Mum ', 'Anna')).toBe('Mum')
    expect(personLabel(key, '', 'Anna')).toBe('Anna')
    expect(personLabel(key, '0366ef25…f579')).toBe(name)
    expect(identonym(key.slice(2))).toBe('')
    expect(identonym('1BoatSLRHtKNngkdXEeobR76b53LETtpyT')).toBe('')
  })
  it('reserves generated names, including disguised ones', () => {
    for (const name of ['~fake', '  ～alias', '˜alias', '∼alias', '〜alias', '⁓alias', '\u200b~alias', 'Hacleb Difmec', 'hacleb-difmec']) {
      expect(chosenName(name)).toBe('')
      expect(personLabel(examples[0][0], name)).toBe(examples[0][1])
    }
  })
})
