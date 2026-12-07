import { P2PKH, PublicKey, Utils } from '@bsv/sdk'
import { newEpicAttempt, publishChainPayment, signChainPayment } from '@bsv/epic/wallet'
import { BrowserWallet } from '../payer.mjs'
import { openProfile } from '../../../../metanet-client-desktop/qa/epic-regtest/native/profile.mjs'

const send = message => window.ReactNativeWebView.postMessage(JSON.stringify(message))
const lock = key => new P2PKH().lock(PublicKey.fromString(key).toAddress('testnet')).toHex()
const plan = { kind: 'fixed-invoice' }
const maxFee = 10000
async function start() {
  const { client, call, outputs, published, saved } = await openProfile('Browser', BrowserWallet)
  let busy = false
  let decision
  let reviewID
  let timer
  async function pay(code) {
    const pending = saved('pending')
    if (pending) {
      if (pending.code !== code) throw Error('Finish publishing the previous approved invoice first')
      const txid = await publishChainPayment(client, code, pending.attempt, plan, published)
      saved('pending', null)
      return txid
    }
    const attempt = newEpicAttempt()
    const funding = new Set((await outputs()).map(o => o.outpoint))
    await signChainPayment(
      client,
      code,
      plan,
      {
        maxFee,
        async approve(tx, fee, r) {
          const recipient = Utils.toHex(r.option.key)
          if (
            r.code !== code ||
            tx.inputs[0].sourceTransaction.id('hex') !== r.tx.id('hex') ||
            tx.inputs[0].sourceOutputIndex !== 0 ||
            tx.outputs[0].satoshis !== Number(r.option.amount) ||
            tx.outputs[0].lockingScript.toHex() !== lock(recipient)
          )
            throw Error('Invalid invoice payout')
          for (const [i, input] of tx.inputs.entries()) {
            const id = input.sourceTransaction.id('hex')
            if (
              !(await call('live', id, input.sourceOutputIndex)) ||
              (i && !funding.has(id + '.' + input.sourceOutputIndex))
            )
              throw Error('Unexpected or spent funding')
          }
          const drafts = Object.values(client.wallet.pendingSignActions).filter(d => d.tx.toHex() === tx.toHex())
          if (drafts.length !== 1) throw Error('Missing wallet funding plan')
          const { dcr } = drafts[0]
          for (const [vout, change] of tx.outputs.entries()) {
            if (!vout) continue
            const row = dcr.outputs.find(o => o.vout === vout)
            if (!row?.derivationSuffix || row.purpose !== 'change') throw Error('Unexpected change output')
            const { publicKey } = await client.wallet.getPublicKey({
              protocolID: [2, '3241645161d8'],
              keyID: dcr.derivationPrefix + ' ' + row.derivationSuffix,
              counterparty: client.identityKey,
              forSelf: true
            })
            if (change.lockingScript.toHex() !== lock(publicKey)) throw Error('Unrecognized change')
          }
          await new Promise((resolve, reject) => {
            reviewID = newEpicAttempt()
            decision = ok => (ok ? resolve() : reject(Error('Payment cancelled')))
            timer = setTimeout(() => decision?.(false), 120000)
            send({ kind: 'review', id: reviewID, amount: Number(r.option.amount), recipient, fee })
          })
        }
      },
      attempt
    )
    saved('pending', { code, attempt })
    const txid = await publishChainPayment(client, code, attempt, plan, published)
    saved('pending', null)
    return txid
  }
  window.epicCommand = async command => {
    if (command.action === 'decision') {
      if (decision && command.id === reviewID) {
        clearTimeout(timer)
        decision(command.confirm === true)
        decision = undefined
      }
      return
    }
    if (busy || command.action !== 'review') return
    busy = true
    try {
      const txid = await pay(command.code.trim())
      send({ kind: 'paid', txid })
    } catch (e) {
      send({ kind: 'error', message: e.message })
    } finally {
      clearTimeout(timer)
      decision = undefined
      busy = false
    }
  }
  send({ kind: 'ready', pending: saved('pending')?.code })
}
start().catch(e => send({ kind: 'unavailable', message: e.message }))
