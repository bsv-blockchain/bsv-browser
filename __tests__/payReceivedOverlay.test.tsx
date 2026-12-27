/**
 * The receipt's one load-bearing property: it does not go away by itself.
 *
 * A toast was the previous treatment and it can be missed entirely — phone face
 * down, in a pocket, not being looked at when it fires. This overlay exists so
 * that "did the money arrive?" is never a question, which only holds if nothing
 * but an explicit acknowledgement can close it. That is what these tests pin.
 *
 * Mocking follows __tests__/payScreen.test.tsx: haptics and i18n stubbed, `t`
 * resolving to the key. Exercise the real mark with fake timers for feedback.
 */
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' }
}))

// Pulled in as a side effect of requireActual-ing the barrel below: its
// LocalStorageProvider chain reaches these native modules at module top level.
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 0),
  hasHardwareAsync: jest.fn(async () => false),
  isEnrolledAsync: jest.fn(async () => false),
  authenticateAsync: jest.fn(async () => ({ success: false })),
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 }
}))
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
  WHEN_UNLOCKED: 'wu',
  AFTER_FIRST_UNLOCK: 'afu',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afudo',
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'wudo'
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number; name?: string }) =>
      opts?.count ? `${key}:${opts.count}` : opts?.name ? `${key}:${opts.name}` : key,
    i18n: { language: 'en' }
  }),
  // Pulled in as a side effect of importing anything from the barrel: its
  // i18n/translations module calls i18n.use(initReactI18next) at module load.
  initReactI18next: { type: '3rdParty', init: () => {} }
}))

// AmountDisplay reaches for wallet settings and an exchange rate. Neither is
// what this file is about, so it becomes plain text.
jest.mock('@bsv/expo-wallet-toolbox/ui/components/wallet/AmountDisplay', () => {
  const { Text } = require('react-native')
  return { __esModule: true, default: ({ children }: { children: number }) => <Text>{`sats:${children}`}</Text> }
})
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }))
const mockSuccess = jest.fn()
// Partial mock: PaymentSuccessOverlay.tsx pulls `sounds` from the same package
// barrel as useTheme/spacing/typography/etc — which this test needs REAL for
// rendering — so only `sounds` is overridden, via requireActual for the rest.
const mockPaymentReceive = jest.fn()
const mockPaymentSend = jest.fn()
jest.mock('@bsv/expo-wallet-toolbox', () => ({
  ...jest.requireActual('@bsv/expo-wallet-toolbox'),
  haptics: { ...jest.requireActual('@bsv/expo-wallet-toolbox').haptics, success: () => mockSuccess() },
  sounds: { paymentReceive: () => mockPaymentReceive(), paymentSend: () => mockPaymentSend(), release: jest.fn() }
}))

// Done returns the user to the wallet so the updated balance is the next thing
// they see. Navigation is the overlay's job — call sites only clean up state.
//
// It must POP to the wallet, not navigate to it. A bare NAVIGATE on a route
// that is already in the stack does not walk back to it: StackRouter filters
// the existing route out and re-pushes it on top, so every screen the payment
// was made from stays underneath. The user lands on the wallet and can swipe
// back into the flow they just finished.
const mockNavigate = jest.fn()
const mockDismissTo = jest.fn()
jest.mock('expo-router', () => ({
  router: {
    navigate: (href: string) => mockNavigate(href),
    dismissTo: (href: string) => mockDismissTo(href)
  }
}))

import React from 'react'
import { outcomeCopy } from '../components/wallet/outcome/outcomePolicy'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { ThemeProvider } from '@bsv/expo-wallet-toolbox'
import ReceivedOverlay from '@bsv/expo-wallet-toolbox/ui/components/pay/PaymentSuccessOverlay'

function draw(props: React.ComponentProps<typeof ReceivedOverlay>) {
  return render(
    <ThemeProvider>
      <ReceivedOverlay {...props} />
    </ThemeProvider>
  )
}

beforeEach(() => {
  mockSuccess.mockClear()
  mockPaymentReceive.mockClear()
  mockPaymentSend.mockClear()
  mockNavigate.mockClear()
  mockDismissTo.mockClear()
})

describe('ReceivedOverlay', () => {
  it('states that a payment was received, and shows the figure', () => {
    draw({ amount: 5000, onDismiss: jest.fn() })
    expect(screen.getByText('Received')).toBeTruthy()
    expect(screen.getByText('sats:5000')).toBeTruthy()
  })

  it('keeps routine credit information in the receipt details', () => {
    draw({ amount: 5000, onDismiss: jest.fn() })
    expect(screen.queryByText('local_pay_added')).toBeNull()
    fireEvent.press(screen.getByLabelText('View payment details'))
    expect(screen.getByText('local_pay_added')).toBeTruthy()
  })

  it('names the count when one event credited several payments', () => {
    draw({ amount: 9000, count: 3, onDismiss: jest.fn() })
    expect(screen.getByText('local_pay_added_multiple:3')).toBeTruthy()
  })

  it('adds a pending line only when the payment has not reached a broadcaster yet', () => {
    draw({ amount: 5000, broadcast: false, onDismiss: jest.fn() })
    expect(screen.getByText('pay_received_not_broadcast')).toBeTruthy()
  })

  it('says nothing extra once the payment has broadcast', () => {
    // The default: most receipts are for money the sender's device could reach
    // the network for. Silence here is the claim that nothing further can be
    // said one way or the other.
    draw({ amount: 5000, onDismiss: jest.fn() })
    expect(screen.queryByText('pay_received_not_broadcast')).toBeNull()
  })

  it('keeps the receipt open when inspecting details', () => {
    const onDismiss = jest.fn()
    draw({ amount: 5000, onDismiss })
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.press(screen.getByLabelText('View payment details'))
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('offers immediate dismissal during the animation', () => {
    draw({ amount: 5000, onDismiss: jest.fn() })
    expect(screen.getByLabelText('done')).toBeTruthy()
  })

  it('dismisses only when acknowledged', () => {
    const onDismiss = jest.fn()
    draw({ amount: 5000, onDismiss })
    fireEvent.press(screen.getByLabelText('done'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('returns to the wallet on acknowledgement, so the updated balance is what the user sees next', () => {
    draw({ amount: 5000, onDismiss: jest.fn() })
    expect(mockDismissTo).not.toHaveBeenCalled()
    fireEvent.press(screen.getByLabelText('done'))
    expect(mockDismissTo).toHaveBeenCalledWith('/')
    // Not navigate: that would leave the finished flow on the stack beneath.
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('sounds the paymentReceive tone, not paymentSend', () => {
    jest.useFakeTimers()
    try {
      draw({ amount: 5000, onDismiss: jest.fn() })
      act(() => {
        jest.advanceTimersByTime(550)
      })
      expect(mockPaymentReceive).toHaveBeenCalled()
      expect(mockPaymentSend).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })
})

/**
 * The same overlay, sent direction. The whole point of the shared component:
 * a payment completing reads identically whichever rail carried it — same
 * staging, same held-until-Done acknowledgement — only the words change.
 */
describe('PaymentSuccessOverlay (sent)', () => {
  it('states that the payment was sent, and shows the figure', () => {
    draw({ amount: 5000, direction: 'sent', onDismiss: jest.fn() })
    expect(screen.getByText('Sent')).toBeTruthy()
    expect(screen.getByText('sats:5000')).toBeTruthy()
    // Receive-only copy stays out of the sent variant.
    expect(screen.queryByText('Received')).toBeNull()
    expect(screen.queryByText('local_pay_added')).toBeNull()
  })

  it('names the recipient when the rail resolved one', () => {
    draw({ amount: 5000, direction: 'sent', recipientName: 'Alice', onDismiss: jest.fn() })
    // The line reads "to Alice" — the recipient named, not a bare name floating under the figure.
    expect(screen.getByText(/Alice/)).toBeTruthy()
  })

  it('offers immediate dismissal during the animation, same as receive', () => {
    const onDismiss = jest.fn()
    draw({ amount: 5000, direction: 'sent', onDismiss })
    fireEvent.press(screen.getByLabelText('done'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('returns to the wallet on acknowledgement, same as receive', () => {
    draw({ amount: 5000, direction: 'sent', onDismiss: jest.fn() })
    fireEvent.press(screen.getByLabelText('done'))
    expect(mockDismissTo).toHaveBeenCalledWith('/')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('sounds the paymentSend tone, not paymentReceive', () => {
    jest.useFakeTimers()
    try {
      draw({ amount: 5000, direction: 'sent', onDismiss: jest.fn() })
      act(() => {
        jest.advanceTimersByTime(550)
      })
      expect(mockPaymentSend).toHaveBeenCalled()
      expect(mockPaymentReceive).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('payment outcome feedback', () => {
  it.each([
    { verification: 'pending', state: 'confirming' },
    { verification: 'not-credited', state: 'uncertain' },
    { broadcast: false, state: 'offline' },
    { failed: true, state: 'failed' }
  ] as const)('does not celebrate $state', ({ state, ...props }) => {
    jest.useFakeTimers()
    try {
      draw({ amount: 125, onDismiss: jest.fn(), ...props })
      act(() => jest.advanceTimersByTime(1000))
      expect(screen.getByText(outcomeCopy('en')[state])).toBeTruthy()
      expect(mockSuccess).not.toHaveBeenCalled()
      expect(mockPaymentReceive).not.toHaveBeenCalled()
      expect(mockPaymentSend).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('opens the identifier from a named receipt and reveals the original value', () => {
    const identityKey = '0366ef25ae5f614c870da7ed6a601bc03a32f910015752306414bfdbc1afe9f579'
    draw({ amount: 125, identityKey, recipientName: 'Alex Morgan', onDismiss: jest.fn() })
    expect(screen.getByText('Alex Morgan')).toBeTruthy()
    expect(screen.queryByText('~sapdyl-tidtyc')).toBeNull()
    fireEvent.press(screen.getByText('Alex Morgan'))
    expect(screen.getByText('~sapdyl-tidtyc')).toBeTruthy()
    expect(screen.getByText('0366 ef25 … afe9 f579')).toBeTruthy()
    expect(screen.queryByText(identityKey)).toBeNull()
    fireEvent.press(screen.getByLabelText(identityKey))
    expect(screen.getByText(identityKey)).toBeTruthy()
    fireEvent.press(screen.getByLabelText(identityKey))
    expect(screen.queryByText(identityKey)).toBeNull()
  })

  it('only labels an acknowledged merchant payment Paid and reveals the transaction', () => {
    const txid = 'ab'.repeat(32)
    draw({ amount: 125, txid, direction: 'sent', merchant: true, merchantAccepted: true, onDismiss: jest.fn() })
    expect(screen.getByText('Paid')).toBeTruthy()
    expect(screen.queryByText(txid)).toBeNull()
    expect(screen.queryByLabelText('View payment details')).toBeNull()
    fireEvent.press(screen.getByLabelText('View receipt'))
    expect(screen.getByText('abab abab … abab abab')).toBeTruthy()
    expect(screen.queryByText(txid)).toBeNull()
    fireEvent.press(screen.getByLabelText(txid))
    expect(screen.getByText(txid)).toBeTruthy()
    fireEvent.press(screen.getByLabelText('activity'))
    expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/wallet', params: { open: txid } })
  })

  it('keeps split behind details and gives the calculator one primary action', () => {
    draw({ amount: 200, direction: 'sent', onDismiss: jest.fn() })
    expect(screen.queryByLabelText('Split bill')).toBeNull()
    fireEvent.press(screen.getByLabelText('View payment details'))
    fireEvent.press(screen.getByLabelText('Split bill'))
    expect(screen.getByText('People including you')).toBeTruthy()
    expect(screen.queryByLabelText('done')).toBeNull()
    expect(screen.queryByLabelText('activity')).toBeNull()
    fireEvent.press(screen.getByLabelText('cancel'))
    expect(screen.getByLabelText('done')).toBeTruthy()
  })

  it('does not turn a token quantity into sats or a request', () => {
    draw({ amount: 0, amountText: '12 POINTS', direction: 'sent', onDismiss: jest.fn() })
    expect(screen.getByText('12 POINTS')).toBeTruthy()
    expect(screen.queryByText('sats:0')).toBeNull()
    expect(screen.queryByLabelText('Split bill')).toBeNull()
  })

  it('cancels the tone if Done is pressed during the animation', () => {
    jest.useFakeTimers()
    try {
      draw({ amount: 125, direction: 'sent', onDismiss: jest.fn() })
      fireEvent.press(screen.getByLabelText('done'))
      act(() => jest.advanceTimersByTime(600))
      expect(mockPaymentSend).not.toHaveBeenCalled()
      expect(mockSuccess).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('distinguishes confirmed wallet credit from outstanding token settlement', () => {
    draw({ amount: 0, amountText: '12 POINTS', issuerPending: true, onDismiss: jest.fn() })
    expect(screen.getByText('Confirming payment')).toBeTruthy()
    expect(screen.getByText('local_pay_added')).toBeTruthy()
    expect(screen.queryByText('Received')).toBeNull()
  })

  it('only plays feedback once, after credit and the ring finish', () => {
    jest.useFakeTimers()
    try {
      const view = (verification: 'pending' | 'verified') => (
        <ThemeProvider>
          <ReceivedOverlay amount={12} verification={verification} onDismiss={jest.fn()} />
        </ThemeProvider>
      )
      const { rerender } = render(view('pending'))
      act(() => jest.advanceTimersByTime(800))
      rerender(view('verified'))
      act(() => jest.advanceTimersByTime(549))
      expect(mockSuccess).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(1))
      rerender(view('verified'))
      act(() => jest.advanceTimersByTime(800))
      expect(mockSuccess).toHaveBeenCalledTimes(1)
      expect(mockPaymentReceive).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })
})
