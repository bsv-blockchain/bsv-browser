import assert from 'node:assert/strict'
import { Utils, P2PKH, PublicKey } from '@bsv/sdk'
import { BrowserWallet, payFixedInvoice } from './payer.mjs'
import { withWallet } from '../../../metanet-client-desktop/qa/epic-regtest/runtime.mjs'

const [code, amount, beneficiary, feeLimit] = process.argv.slice(2)
const maxFee = Number(feeLimit)
assert.ok(
  /^[1-9][0-9]*$/.test(amount) &&
    /^(02|03)[0-9a-f]{64}$/.test(beneficiary) &&
    Number.isSafeInteger(maxFee) &&
    maxFee >= 0,
  'Supply the code, approved satoshis, expected compressed key, and maximum fee'
)
const result = await withWallet(BrowserWallet, 'Browser', async ({ client, db, published, json }) => {
  let reviewedFee
  const txid = await payFixedInvoice(
    client,
    code,
    {
      maxFee,
      async approve(tx, fee, r) {
        assert.equal(r.code, code)
        assert.equal(r.option.amount, amount, 'Invoice amount differs from approval')
        assert.equal(Utils.toHex(r.option.key), beneficiary, 'Invoice beneficiary differs from approval')
        assert.equal(
          tx.outputs[0].lockingScript.toHex(),
          new P2PKH().lock(PublicKey.fromString(beneficiary).toAddress('testnet')).toHex()
        )
        assert.equal(tx.outputs[0].satoshis, Number(amount))
        assert.equal(tx.inputs[0].sourceTransaction.id('hex'), r.tx.id('hex'))
        assert.equal(tx.inputs[0].sourceOutputIndex, 0)
        for (const input of tx.inputs) {
          const id = input.sourceTransaction.id('hex')
          assert.ok(json('gettxout', id, input.sourceOutputIndex), 'Stale source')
          if (input !== tx.inputs[0])
            assert.ok(
              await db('outputs').where({ txid: id, vout: input.sourceOutputIndex }).first(),
              'Unknown Browser funding'
            )
        }
        const drafts = Object.values(client.wallet.pendingSignActions).filter(draft => draft.tx.toHex() === tx.toHex())
        assert.equal(drafts.length, 1, 'Missing Browser funding plan for these exact bytes')
        const plan = drafts[0].dcr
        for (const [vout, change] of tx.outputs.entries()) {
          if (vout === 0) continue
          const row = plan.outputs.find(o => o.vout === vout)
          assert.ok(row?.derivationSuffix && row.purpose === 'change', 'Unexpected payment output')
          const { publicKey } = await client.wallet.getPublicKey({
            protocolID: [2, '3241645161d8'],
            keyID: plan.derivationPrefix + ' ' + row.derivationSuffix,
            counterparty: client.identityKey,
            forSelf: true
          })
          assert.equal(
            change.lockingScript.toHex(),
            new P2PKH().lock(PublicKey.fromString(publicKey).toAddress('testnet')).toHex(),
            'Unrecognized Browser change'
          )
        }
        assert.ok(fee <= maxFee)
        reviewedFee = fee
      }
    },
    published
  )
  return { txid, fee: reviewedFee, identity: client.identityKey, block: json('getrawtransaction', txid, 1).blockhash }
})
console.log(JSON.stringify(result))
