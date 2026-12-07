import { decodeCode } from '@bsv/epic/core'
import { newEpicAttempt, publishChainPayment, signChainPayment } from '@bsv/epic/wallet'

const regtestGenesis = '0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206'
const plan = { kind: 'fixed-invoice' }

export async function payFixedInvoice(client, code, review, alreadyPublished, attempt = newEpicAttempt()) {
  if (client.chain.genesis !== regtestGenesis || decodeCode(code).scheme !== 'epic-unsafe')
    throw Error('Expected a local regtest prototype invoice')
  await signChainPayment(client, code, plan, review, attempt)
  return publishChainPayment(client, code, attempt, plan, alreadyPublished)
}

// Use the Browser's mobile wallet engine for the local regtest entry point.
export { Wallet as BrowserWallet } from '@bsv/wallet-toolbox-mobile'
