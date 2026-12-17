import React, { useRef } from 'react'
import { Modal } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import QRScanner from '@bsv/expo-wallet-toolbox/ui/components/QRScanner'
import { classifyScan } from '@bsv/expo-wallet-toolbox/core/pay/rails'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'

/**
 * Preferences → Scan QR code and the wallet's scan button: one scanner for any code. A website
 * opens in a new tab; a desktop sign-in code (bsv-browser:// or bsv-wallet://pair) opens its
 * approval screen, as the camera app's link would; a payment code (an identity key, an address,
 * peerpay:, a nearby payment) goes to Pay, read by the same classifyScan Pay's own scanner uses;
 * anything else says it isn't one and keeps scanning.
 */
export type ScanResult = { kind: 'web'; url: string } | { kind: 'pay' | 'sign-in'; path: string } | null

/** What a scanned code is: exported for tests. */
export function routeScan(raw: string): ScanResult {
  const text = raw.trim()
  if (/^bsv-(?:browser|wallet):\/\/pair(?:[?/#]|$)/i.test(text)) {
    const q = text.indexOf('?')
    return { kind: 'sign-in', path: `/pair${q >= 0 ? text.slice(q) : ''}` }
  }
  if (/^https?:\/\/\S+$/i.test(text)) return { kind: 'web', url: text }
  // a bare domain ("example.com/page"): a website, over https
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text) && !/^\d+(\.\d+)*$/.test(text)) {
    return { kind: 'web', url: `https://${text}` }
  }
  if (/^peerpay:/i.test(text)) return { kind: 'pay', path: `/pay?cell=pay-handle&peerpay=${encodeURIComponent(text)}` }
  const target = classifyScan(text)
  if (!target) return null
  if (target.kind === 'handle') {
    const sats = target.sats ? `&sats=${target.sats}` : ''
    return { kind: 'pay', path: `/pay?identityKey=${encodeURIComponent(target.identityKey)}${sats}` }
  }
  if (target.kind === 'address') {
    const sats = target.sats ? `&sats=${target.sats}` : ''
    return { kind: 'pay', path: `/pay?address=${encodeURIComponent(target.address)}${sats}` }
  }
  // a nearby payment's session: Pay's own scanner joins it
  return { kind: 'pay', path: '/pay?cell=pay-nearby' }
}

export function ScanCode({ visible, onClose, onOpenUrl }: { visible: boolean; onClose: () => void; onOpenUrl: (url: string) => void }) {
  const { t } = useTranslation()
  // an unrecognised code is said once, not on every frame it stays in view
  const lastRefused = useRef('')
  const onScan = (data: string) => {
    const result = routeScan(data)
    if (!result) {
      if (lastRefused.current !== data) showToast(t('scan_not_recognised'), { type: 'error' })
      lastRefused.current = data
      return
    }
    lastRefused.current = ''
    onClose()
    if (result.kind === 'web') onOpenUrl(result.url)
    else router.push(result.path as never)
  }
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <QRScanner onScan={onScan} onClose={onClose} hintText={t('scan_qr_hint')} multiScan />
    </Modal>
  )
}
