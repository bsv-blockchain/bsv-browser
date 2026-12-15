import React from 'react'
import { Platform } from 'react-native'
import { act, cleanup, fireEvent, render } from '@testing-library/react-native'
import MnemonicScreen from '../app/auth/mnemonic'
import { PrivateKey } from '@bsv/sdk'
import { Directory } from 'expo-file-system'
import type { QuizQuestion } from '../utils/backupQuiz'

let mockFlow: 'backup' | 'import' | undefined
let mockSecretsReady = true
let mockExistingIdentity = false
let mockWalletBuilt = false
const mockReplace = jest.fn()
const mockBack = jest.fn()
const mockHasStoredIdentity = jest.fn()
const mockCreateMnemonic = jest.fn()
const mockGetMnemonic = jest.fn()
const mockUnlock = jest.fn()
const mockGetRecoveredKey = jest.fn()
const mockSetRecoveredKey = jest.fn()
const mockDeleteMnemonic = jest.fn()
const mockDeleteRecoveredKey = jest.fn()
const mockBuildRecoveredKey = jest.fn()
const mockRecoverMnemonic = jest.fn()
const mockWriteFile = jest.fn()
const mockReadFile = jest.fn()
const mockCreateFile = jest.fn()
const mockPhrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
let mockIdentityKey: string
const mockStoreMnemonic = jest.fn()
const mockGenerate = jest.fn()
const mockBuild = jest.fn()
const mockRebuild = jest.fn()
const mockMarkPending = jest.fn()
const mockAttest = jest.fn()
const mockRecordWalletAttest = jest.fn()
const mockGetManagers = jest.fn()
const mockPrint = jest.fn()
const mockToast = jest.fn()
const mockAdminOriginator = 'urn:bsv-wallet:internal-admin'

jest.mock('expo-router', () => ({
  router: { replace: (...args: unknown[]) => mockReplace(...args), back: () => mockBack(), dismissAll: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ flow: mockFlow })
}))
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key })
}))
jest.mock('@/context/i18n/browserTranslations', () => ({
  __esModule: true,
  default: { t: (key: string) => key, language: 'en' }
}))
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }))
const mockCopySecret = jest.fn()
const mockUseSecureWindow = jest.fn()
jest.mock('@/utils/secureClipboard', () => ({
  copySecret: (...args: unknown[]) => mockCopySecret(...args),
  useSecureWindow: (active: boolean) => mockUseSecureWindow(active)
}))
// the real quiz, with the last one built kept so a test can answer it
let mockLastQuiz: QuizQuestion[] = []
jest.mock('@/utils/backupQuiz', () => {
  const actual = jest.requireActual('../utils/backupQuiz')
  return {
    ...actual,
    buildBackupQuiz: (...args: unknown[]) => (mockLastQuiz = actual.buildBackupQuiz(...args))
  }
})
jest.mock('expo-file-system', () => ({
  Directory: { pickDirectoryAsync: jest.fn() }
}))
jest.mock('@bsv/expo-wallet-toolbox/core/theme/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, isDark: false })
}))
jest.mock('@bsv/expo-wallet-toolbox/core/context/WalletContext', () => ({
  useWallet: () => ({
    buildWalletFromMnemonic: mockBuild,
    buildWalletFromRecoveredKey: mockBuildRecoveredKey,
    rebuildWallet: mockRebuild,
    backupRestore: { phase: 'idle' },
    getBackupRestore: () => ({ phase: 'idle' }),
    walletBuilt: mockWalletBuilt,
    walletBuilding: false,
    getManagers: () => mockGetManagers(),
    adminOriginator: mockAdminOriginator
  })
}))
jest.mock('@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider', () => ({
  useLocalStorage: () => ({
    createMnemonic: mockCreateMnemonic,
    setMnemonic: mockStoreMnemonic,
    getMnemonic: mockGetMnemonic,
    unlock: mockUnlock,
    getRecoveredKey: mockGetRecoveredKey,
    setRecoveredKey: mockSetRecoveredKey,
    deleteMnemonic: mockDeleteMnemonic,
    deleteRecoveredKey: mockDeleteRecoveredKey,
    hasStoredIdentity: mockHasStoredIdentity,
    secretsReady: mockSecretsReady
  })
}))
jest.mock('@bsv/expo-wallet-toolbox/core/mnemonicWallet', () => ({
  generateMnemonicWallet: () => mockGenerate(),
  recoverMnemonicWallet: (phrase: string) => mockRecoverMnemonic(phrase),
  validateMnemonic: () => true
}))
jest.mock('@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation', () => ({
  backupAttestation: { markPending: (...args: unknown[]) => mockMarkPending(...args), set: (...args: unknown[]) => mockAttest(...args) },
  recordBackupAttestation: (...args: unknown[]) => mockRecordWalletAttest(...args)
}))
jest.mock('@bsv/expo-wallet-toolbox/ui/printRecoveryShares', () => ({ printRecoveryShares: (...args: unknown[]) => mockPrint(...args) }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard', () => ({ showAlert: jest.fn() }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/Toast', () => ({ showToast: (...args: unknown[]) => mockToast(...args) }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/CustomSafeArea', () => {
  return { __esModule: true, default: jest.requireActual('react-native').View }
})
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale', () => {
  return { __esModule: true, default: jest.requireActual('react-native').Pressable }
})
jest.mock('@/components/art/KeysArt', () => ({ KeysArt: () => null }))
// The shared Button pulls the toolbox barrel (and its i18n init); a plain pressable label stands in.
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/Button', () => {
  const { Pressable, Text } = jest.requireActual('react-native')
  const R = jest.requireActual('react')
  const Button = ({ label, onPress, disabled, loading, testID, accessibilityLabel }: any) =>
    R.createElement(
      Pressable,
      {
        onPress: disabled || loading ? undefined : onPress,
        disabled: !!(disabled || loading),
        testID,
        accessibilityRole: 'button',
        accessibilityLabel: accessibilityLabel ?? label,
        accessibilityState: { disabled: !!(disabled || loading), busy: !!loading }
      },
      R.createElement(Text, null, label)
    )
  return { __esModule: true, Button, default: Button, BUTTON_RADIUS: 12 }
})
// Asks before secrets (utils/reauth.ts): passes unless a test says otherwise.
const mockReauth = jest.fn()
jest.mock('@/stores/securityStore', () => ({
  __esModule: true,
  default: { reauthenticate: (...args: unknown[]) => mockReauth(...args) }
}))
const mockPrintKit = jest.fn()
jest.mock('@/utils/printEmergencyKit', () => ({ printEmergencyKit: (...args: unknown[]) => mockPrintKit(...args) }))
const mockTryOutRefresh = jest.fn()
jest.mock('@/stores/tryOutStore', () => ({
  __esModule: true,
  default: { refresh: (...args: unknown[]) => mockTryOutRefresh(...args), mark: jest.fn() }
}))
const mockStartTryOut = jest.fn()
jest.mock('@/components/tryout/useStartTryOut', () => ({
  useStartTryOut: () => ({ start: (...args: unknown[]) => mockStartTryOut(...args), starting: null })
}))
jest.mock('@/components/wallet/OpeningSteps', () => ({ OpeningSteps: () => null }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/Celebration', () => {
  const { Text } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <Text>celebration</Text> }
})

/** the print button lives on the Key slices tab */
async function showAction(screen: ReturnType<typeof render>, action: string) {
  if (action === 'backup_print_slices') {
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'backup_tab_slices' })))
  }
}

/** "Show my recovery phrase": the words are hidden until then. */
async function reveal(screen: ReturnType<typeof render>) {
  const button = screen.queryByTestId('reveal-phrase')
  if (button) await act(async () => fireEvent.press(button))
}

async function renderScreen() {
  const screen = render(<MnemonicScreen />)
  await act(async () => {})
  await reveal(screen)
  return screen
}

async function waitForHandwrittenBackup() {
  await act(async () => jest.advanceTimersByTime(15_000))
}

/** tap the right word for every question of the word check on screen */
async function answerQuiz(screen: ReturnType<typeof render>) {
  for (const question of mockLastQuiz) {
    await act(async () => fireEvent.press(screen.getByRole('button', { name: question.answer })))
  }
}

/** Confirm, then pass the word check if one is asked */
async function confirmBackup(screen: ReturnType<typeof render>) {
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  if (screen.queryByTestId('backup-quiz')) await answerQuiz(screen)
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockLastQuiz = []
  mockFlow = undefined
  mockSecretsReady = true
  mockExistingIdentity = false
  mockWalletBuilt = false
  mockHasStoredIdentity.mockImplementation(async () => mockExistingIdentity)
  mockCreateMnemonic.mockImplementation(async () => {
    mockExistingIdentity = true
    return true
  })
  mockStoreMnemonic.mockResolvedValue(true)
  mockRecoverMnemonic.mockImplementation(jest.requireActual('@bsv/expo-wallet-toolbox/core/mnemonicWallet').recoverMnemonicWallet)
  mockIdentityKey = mockRecoverMnemonic(mockPhrase).identityKey
  mockRecoverMnemonic.mockClear()
  mockUnlock.mockResolvedValue({ status: 'unlocked' })
  mockGetMnemonic.mockResolvedValue(mockPhrase)
  mockGetRecoveredKey.mockResolvedValue(null)
  mockDeleteMnemonic.mockResolvedValue(undefined)
  mockDeleteRecoveredKey.mockResolvedValue(undefined)
  mockGenerate.mockReturnValue({ mnemonic: mockPhrase, identityKey: mockIdentityKey })
  mockBuild.mockResolvedValue(undefined)
  mockRebuild.mockResolvedValue(undefined)
  mockMarkPending.mockResolvedValue(undefined)
  mockAttest.mockResolvedValue(undefined)
  mockRecordWalletAttest.mockResolvedValue(true)
  mockGetManagers.mockReturnValue({})
  mockPrint.mockResolvedValue({ ok: true })
  mockWriteFile.mockReset()
  mockReadFile.mockImplementation(async () => mockWriteFile.mock.calls.at(-1)?.[0])
  mockCreateFile.mockReturnValue({ write: mockWriteFile, text: mockReadFile })
  jest.mocked(Directory.pickDirectoryAsync).mockResolvedValue({ createFile: mockCreateFile } as unknown as Directory)
  mockCopySecret.mockResolvedValue(true)
  mockReauth.mockResolvedValue(true)
  mockPrintKit.mockResolvedValue(undefined)
  mockStartTryOut.mockResolvedValue('created')
  jest.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  jest.useRealTimers()
  jest.restoreAllMocks()
})

it('waits for migration before reading backup material without redirecting or exposing creation', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  mockSecretsReady = false
  const screen = await renderScreen()

  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(screen.queryByText('import_existing_wallet')).toBeNull()
  expect(mockReplace).not.toHaveBeenCalled()
  expect(mockGetMnemonic).not.toHaveBeenCalled()
  expect(mockGetRecoveredKey).not.toHaveBeenCalled()
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  expect(mockStoreMnemonic).not.toHaveBeenCalled()

  await act(async () => jest.advanceTimersByTime(30_000))
  mockSecretsReady = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(14_999))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(1))
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(mockGetMnemonic).toHaveBeenCalledTimes(1)
  expect(mockRecoverMnemonic).toHaveBeenCalledWith(mockPhrase)
  expect(mockGetRecoveredKey).not.toHaveBeenCalled()
})

it('displays the saved phrase only after its read completes and confirms a handwritten backup after the word check', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishRead!: (phrase: string) => void
  mockGetMnemonic.mockReturnValue(new Promise<string>(resolve => { finishRead = resolve }))
  const screen = await renderScreen()
  expect(screen.queryByText(mockPhrase)).toBeNull()
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(screen.queryByPlaceholderText('enter_recovery_words')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
  expect(mockAttest).not.toHaveBeenCalled()

  await act(async () => jest.advanceTimersByTime(30_000))
  await act(async () => finishRead(mockPhrase))
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(14_999))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  expect(screen.queryByText('backup_confirm_ready')).toBeNull()
  expect(mockAttest).not.toHaveBeenCalled()
  await act(async () => jest.advanceTimersByTime(1))
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(screen.getByText('backup_confirm_ready')).toBeTruthy()
  expect(screen.queryByText('go_back')).toBeNull()
  expect(screen.queryByText('continue')).toBeNull()
  expect(screen.queryByText('acknowledgment_text')).toBeNull()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(screen.getByTestId('backup-quiz')).toBeTruthy()
  expect(mockLastQuiz).toHaveLength(3)
  expect(mockAttest).not.toHaveBeenCalled()
  await answerQuiz(screen)

  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockToast).toHaveBeenCalledWith('mnemonic_backup_confirmed', { type: 'success' })
  expect(mockPrint).not.toHaveBeenCalled()
  expect(mockCopySecret).not.toHaveBeenCalled()
  expect(Directory.pickDirectoryAsync).not.toHaveBeenCalled()
  expect(mockReplace).not.toHaveBeenCalled()
  expect(screen.queryByText('celebration')).toBeNull()
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  expect(mockStoreMnemonic).not.toHaveBeenCalled()
  expect(mockSetRecoveredKey).not.toHaveBeenCalled()
  expect(mockBuild).not.toHaveBeenCalled()
  expect(mockBuildRecoveredKey).not.toHaveBeenCalled()
  expect(mockMarkPending).not.toHaveBeenCalled()
})

/**
 * Shape, not content: this screen's whole job is to put key material on
 * screen, so its layout is asserted here rather than by looking at a running
 * app. Pins the parity redesign — one warning treatment (the bordered phrase
 * block), no banner, no inline biometric note, and the print button introduced
 * as its own distinct medium.
 */
it('renders the backup screen as one warning treatment with a distinct print section', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()

  expect(screen.getByText('save_words_title')).toBeTruthy()
  expect(screen.getByText('save')).toBeTruthy()
  expect(screen.getByText('copy')).toBeTruthy()
  // Confirm is always at the bottom, locked until the words have been saved
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()

  // the printed slices live on their own tab
  expect(screen.queryByText('backup_print_slices')).toBeNull()
  await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'backup_tab_slices' })))
  expect(screen.getByText('backup_slices_title')).toBeTruthy()
  expect(screen.getByText('backup_print_slices')).toBeTruthy()

  // Removed upstream: the red banner duplicated the warning the phrase block
  // now carries, and the biometric note has no counterpart on this screen.
  expect(screen.queryByText(/only way/)).toBeNull()
  expect(screen.queryByText(/Write down these/)).toBeNull()
  expect(screen.queryByText(/keep them somewhere safe/)).toBeNull()
  expect(screen.queryByText(/encrypted with a key that Face ID/)).toBeNull()
})

it('says there is no wallet yet, instead of a failed unlock, when none is stored', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = false
  const screen = await renderScreen()

  expect(screen.getByText('backup_no_wallet_title')).toBeTruthy()
  expect(mockGetMnemonic).not.toHaveBeenCalled()
  expect(mockUnlock).not.toHaveBeenCalled()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'import_prompt_create' })))
  expect(mockReplace).toHaveBeenCalledWith('/auth/mnemonic')
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
})

it.each(['cancelled', 'failed', 'missing'])('keeps a %s backup read in a retry-only state', async outcome => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  if (outcome === 'failed') mockGetMnemonic.mockRejectedValueOnce(new Error('read failed'))
  else mockGetMnemonic.mockResolvedValueOnce(null)
  const screen = await renderScreen()

  expect(screen.getByText('backup_read_error_title')).toBeTruthy()
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(screen.queryByPlaceholderText('enter_recovery_words')).toBeNull()
  expect(mockReplace).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  expect(mockAttest).not.toHaveBeenCalled()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'go_back' })))
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockAttest).not.toHaveBeenCalled()

  await act(async () => fireEvent.press(screen.getByText('backup_unlock_retry')))
  expect(mockUnlock).toHaveBeenCalledTimes(1)
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(mockGetMnemonic).toHaveBeenCalledTimes(2)
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockBuild).not.toHaveBeenCalled()
})

it('ignores a pending secret read after leaving the screen', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishRead!: (phrase: string | null) => void
  mockGetMnemonic.mockReturnValue(new Promise<string | null>(resolve => { finishRead = resolve }))
  const screen = await renderScreen()
  screen.unmount()
  await act(async () => finishRead(null))

  expect(mockGetRecoveredKey).not.toHaveBeenCalled()
  expect(mockRecoverMnemonic).not.toHaveBeenCalled()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockGenerate).not.toHaveBeenCalled()
})

it('keeps unlock failures on the backup retry screen', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  mockGetMnemonic.mockResolvedValueOnce(null)
  mockUnlock.mockRejectedValueOnce(new Error('unlock failed'))
  const screen = await renderScreen()
  await act(async () => fireEvent.press(screen.getByText('backup_unlock_retry')))

  expect(screen.getByText('backup_read_error_title')).toBeTruthy()
  expect(mockGetMnemonic).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  expect(mockReplace).not.toHaveBeenCalled()

  await act(async () => fireEvent.press(screen.getByText('backup_unlock_retry')))
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
})

it('persists confirmation under the live wallet identity the reminder banner reads', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const walletIdentity = '03' + 'c'.repeat(62)
  const wallet = { getPublicKey: jest.fn(async () => ({ publicKey: walletIdentity })) }
  mockGetManagers.mockReturnValue({ permissionsManager: wallet })
  const screen = await renderScreen()
  await reveal(screen)
  await waitForHandwrittenBackup()
  await confirmBackup(screen)

  // Phrase-derived key (what this screen computes) and the wallet identity
  // (what WalletHome's needsReminder reads) must both be written. Either
  // alone left the "Your Wallet is Not Backed Up" card in place.
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(mockRecordWalletAttest).toHaveBeenCalledWith(wallet, mockAdminOriginator, 'phrase')
  expect(walletIdentity).not.toBe(mockIdentityKey)
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockToast).toHaveBeenCalledWith('mnemonic_backup_confirmed', { type: 'success' })
})

it('writes the wallet-scoped flag on Confirm after a copy', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const walletIdentity = '03' + 'd'.repeat(62)
  const wallet = { getPublicKey: jest.fn(async () => ({ publicKey: walletIdentity })) }
  mockGetManagers.mockReturnValue({ permissionsManager: wallet })
  const screen = await renderScreen()
  await reveal(screen)
  await act(async () => fireEvent.press(screen.getByText('copy')))
  // a copy is not a backup (the clipboard is wiped): nothing is written yet
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockRecordWalletAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()

  await confirmBackup(screen)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(mockRecordWalletAttest).toHaveBeenCalledWith(wallet, mockAdminOriginator, 'phrase')
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('does not leave backup when the wallet-scoped flag cannot be saved', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const wallet = { getPublicKey: jest.fn(async () => ({ publicKey: '03' + 'e'.repeat(62) })) }
  mockGetManagers.mockReturnValue({ permissionsManager: wallet })
  mockRecordWalletAttest.mockResolvedValueOnce(false)
  const screen = await renderScreen()
  await reveal(screen)
  await waitForHandwrittenBackup()
  await confirmBackup(screen)

  expect(mockToast).toHaveBeenCalledWith('Unable to save backup confirmation. Please try again.', { type: 'error' })
  expect(mockBack).not.toHaveBeenCalled()
  expect(screen.getByTestId('backup-quiz')).toBeTruthy()

  // the last right answer is the retry
  await act(async () => fireEvent.press(screen.getByRole('button', { name: mockLastQuiz.at(-1)!.answer })))
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockRecordWalletAttest).toHaveBeenCalledTimes(2)
})

it('does not leave backup when saving its acknowledgment fails', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  mockAttest.mockRejectedValueOnce(new Error('attestation write failed'))
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  await confirmBackup(screen)

  expect(mockToast).toHaveBeenCalledWith('mnemonic_err_save_backup', { type: 'error' })
  expect(mockBack).not.toHaveBeenCalled()
  expect(screen.getByTestId('backup-quiz')).toBeTruthy()
  expect(screen.queryByText('celebration')).toBeNull()
  expect(mockBuild).not.toHaveBeenCalled()

  // the last right answer is the retry
  await act(async () => fireEvent.press(screen.getByRole('button', { name: mockLastQuiz.at(-1)!.answer })))
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockAttest).toHaveBeenCalledTimes(2)
})

it('persists one confirmation before returning even when tapped twice in the same render', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishConfirmation!: () => void
  mockAttest.mockReturnValueOnce(new Promise<void>(resolve => { finishConfirmation = resolve }))
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  const confirm = screen.getByRole('button', { name: 'Confirm' })

  await act(async () => {
    fireEvent.press(confirm)
    fireEvent.press(confirm)
  })
  expect(mockAttest).not.toHaveBeenCalled()
  const [first, second, last] = mockLastQuiz
  await act(async () => fireEvent.press(screen.getByRole('button', { name: first.answer })))
  await act(async () => fireEvent.press(screen.getByRole('button', { name: second.answer })))
  const finalAnswer = screen.getByRole('button', { name: last.answer })
  await act(async () => {
    fireEvent.press(finalAnswer)
    fireEvent.press(finalAnswer)
  })

  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockBack).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: last.answer })).toBeDisabled()
  expect(mockToast).not.toHaveBeenCalledWith('mnemonic_backup_confirmed', { type: 'success' })

  await act(async () => finishConfirmation())
  expect(mockBack).toHaveBeenCalledTimes(1)
  await act(async () => fireEvent.press(screen.getByRole('button', { name: last.answer })))
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('does not record a backup merely by opening and leaving the recovery page', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'go_back' })))
  expect(mockBack).toHaveBeenCalledTimes(1)
  screen.unmount()

  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockMarkPending).not.toHaveBeenCalled()
})

it.each(['save', 'backup_print_slices'])('attests immediately after successful %s and waits for Confirm to leave', async action => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await showAction(screen, action)
  await act(async () => fireEvent.press(screen.getByText(action)))
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, action === 'backup_print_slices' ? 'shares' : 'phrase')
  expect(mockBack).not.toHaveBeenCalled()

  // a verified file or a print needs no word check
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(screen.queryByTestId('backup-quiz')).toBeNull()
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('copies through the secure clipboard and still asks for the word check', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => fireEvent.press(screen.getByText('copy')))

  expect(mockCopySecret).toHaveBeenCalledWith(mockPhrase)
  expect(mockToast).toHaveBeenCalledWith('backup_copied_clears', { type: 'success' })
  // the clipboard is wiped a minute later, so a copy is not a backup
  expect(mockAttest).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()

  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(screen.getByTestId('backup-quiz')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
  await answerQuiz(screen)
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('blocks screenshots while the phrase is on screen', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishRead!: (phrase: string) => void
  mockGetMnemonic.mockReturnValue(new Promise<string>(resolve => { finishRead = resolve }))
  const screen = await renderScreen()
  expect(mockUseSecureWindow).toHaveBeenLastCalledWith(false)
  await act(async () => finishRead(mockPhrase))
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(mockUseSecureWindow).toHaveBeenLastCalledWith(true)
})

it('keeps a wrong pick on the same question with an inline error and can return to the phrase', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  const [first] = mockLastQuiz
  const wrong = first.choices.find(choice => choice !== first.answer)!
  expect(screen.queryByText('backup_quiz_wrong')).toBeNull()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: wrong })))

  expect(screen.getByText('backup_quiz_wrong')).toBeTruthy()
  expect(screen.getByTestId('backup-quiz')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()

  // retry on the same question clears the error
  await act(async () => fireEvent.press(screen.getByRole('button', { name: first.answer })))
  expect(screen.queryByText('backup_quiz_wrong')).toBeNull()

  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'backup_quiz_show_phrase' })))
  expect(screen.queryByTestId('backup-quiz')).toBeNull()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()

  // the back arrow during the check also returns to the phrase, not out of the screen
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'go_back' })))
  expect(screen.queryByTestId('backup-quiz')).toBeNull()
  expect(mockBack).not.toHaveBeenCalled()
})

it('skips the word check in backup without recording a backup', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'backup_quiz_skip' })))

  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockToast).not.toHaveBeenCalledWith('mnemonic_backup_confirmed', { type: 'success' })
})

it('skips the word check on a new wallet: celebrates, but the reminder stays pending', async () => {
  const screen = await renderScreen()
  await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))
  await waitForHandwrittenBackup()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'backup_quiz_skip' })))

  expect(screen.getByText('celebration')).toBeTruthy()
  expect(mockMarkPending).toHaveBeenCalledWith(mockIdentityKey)
  expect(mockAttest).not.toHaveBeenCalled()
})

it.each(['save', 'copy', 'backup_print_slices'])('waits for %s to finish before allowing confirmation', async action => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishExport!: () => void
  if (action === 'save') {
    jest.mocked(Directory.pickDirectoryAsync).mockReturnValueOnce(new Promise<Directory>(resolve => {
      finishExport = () => resolve({ createFile: mockCreateFile } as unknown as Directory)
    }))
  } else if (action === 'copy') {
    mockCopySecret.mockReturnValueOnce(new Promise<boolean>(resolve => { finishExport = () => resolve(true) }))
  } else {
    mockPrint.mockReturnValueOnce(new Promise<{ ok: true }>(resolve => { finishExport = () => resolve({ ok: true }) }))
  }
  const screen = await renderScreen()
  await showAction(screen, action)
  await act(async () => { fireEvent.press(screen.getByText(action)) })
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await waitForHandwrittenBackup()
  const confirm = screen.getByRole('button', { name: 'Confirm' })
  await act(async () => fireEvent.press(confirm))
  expect(confirm).toBeDisabled()
  expect(mockAttest).not.toHaveBeenCalled()
  await act(async () => finishExport())
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  // a copy records nothing until the word check passes
  if (action === 'copy') expect(mockAttest).not.toHaveBeenCalled()
  else expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, action === 'backup_print_slices' ? 'shares' : 'phrase')
  expect(mockBack).not.toHaveBeenCalled()

  await confirmBackup(screen)
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, action === 'backup_print_slices' ? 'shares' : 'phrase')
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it.each(['copy rejection', 'copy false', 'save cancelled', 'save create failed', 'save write failed', 'save verification failed', 'print cancelled', 'print failed'])('does not attest or reveal confirmation early on %s', async outcome => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let action = 'backup_print_slices'
  if (outcome === 'copy rejection') mockCopySecret.mockRejectedValueOnce(new Error('clipboard failed'))
  if (outcome === 'copy false') mockCopySecret.mockResolvedValueOnce(false)
  if (outcome.startsWith('copy')) action = 'copy'
  if (outcome === 'save cancelled') jest.mocked(Directory.pickDirectoryAsync).mockRejectedValueOnce(new Error('cancelled'))
  if (outcome === 'save create failed') mockCreateFile.mockImplementationOnce(() => { throw new Error('create failed') })
  if (outcome === 'save write failed') mockWriteFile.mockImplementationOnce(() => { throw new Error('write failed') })
  if (outcome === 'save verification failed') mockReadFile.mockResolvedValueOnce('')
  if (outcome.startsWith('save')) action = 'save'
  if (outcome === 'print cancelled') mockPrint.mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
  if (outcome === 'print failed') mockPrint.mockRejectedValueOnce(new Error('print failed'))
  const screen = await renderScreen()
  await showAction(screen, action)
  await act(async () => fireEvent.press(screen.getByText(action)))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()
  if (outcome.startsWith('save') && outcome !== 'save cancelled') {
    expect(mockToast).toHaveBeenCalledWith('mnemonic_err_save_keys', { type: 'error' })
  } else {
    expect(mockToast).not.toHaveBeenCalledWith('mnemonic_err_save_keys', { type: 'error' })
  }
  await waitForHandwrittenBackup()
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
})

it.each(['save', 'backup_print_slices'])('allows retrying a failed %s attestation with Confirm', async action => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  mockAttest.mockRejectedValueOnce(new Error('attestation failed'))
  const screen = await renderScreen()
  await showAction(screen, action)
  await act(async () => fireEvent.press(screen.getByText(action)))
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  expect(mockToast).toHaveBeenCalledWith('mnemonic_err_save_backup', { type: 'error' })
  expect(mockBack).not.toHaveBeenCalled()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(mockAttest).toHaveBeenNthCalledWith(2, mockIdentityKey, action === 'backup_print_slices' ? 'shares' : 'phrase')
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('waits until the generated wallet finishes building before allowing confirmation', async () => {
  let finishBuild!: () => void
  mockBuild.mockReturnValueOnce(new Promise<void>(resolve => { finishBuild = resolve }))
  const screen = await renderScreen()
  await act(async () => { fireEvent.press(screen.getByText('create_new_wallet')) })
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await waitForHandwrittenBackup()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(mockAttest).not.toHaveBeenCalled()

  await act(async () => finishBuild())
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  await confirmBackup(screen)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(screen.getByText('celebration')).toBeTruthy()
})

it('switches a reused import screen into existing-key backup and ignores stale import handlers', async () => {
  mockFlow = 'import'
  const screen = await renderScreen()
  fireEvent.changeText(screen.getByPlaceholderText('enter_recovery_words'), 'imported test mnemonic')
  let importButton = screen.getAllByText('import_wallet')[1].parent!
  while (!importButton.props.onPress) importButton = importButton.parent!
  const staleImport = importButton.props.onPress

  mockFlow = 'backup'
  mockExistingIdentity = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  await act(async () => staleImport())
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(screen.queryByPlaceholderText('enter_recovery_words')).toBeNull()
  expect(mockStoreMnemonic).not.toHaveBeenCalled()
  expect(mockBuild).not.toHaveBeenCalled()
})

it('blocks a stale create handler when a reused screen changes to backup', async () => {
  const screen = await renderScreen()
  let createButton = screen.getByText('create_new_wallet').parent!
  while (!createButton.props.onPress) createButton = createButton.parent!
  const staleCreate = createButton.props.onPress

  mockFlow = 'backup'
  mockExistingIdentity = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  await act(async () => staleCreate())
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
})

it('blocks an in-flight create identity check when the screen changes to backup', async () => {
  const screen = await renderScreen()
  let finishIdentityCheck!: (existing: boolean) => void
  mockHasStoredIdentity.mockReturnValueOnce(new Promise<boolean>(resolve => { finishIdentityCheck = resolve }))
  await act(async () => { fireEvent.press(screen.getByText('create_new_wallet')) })

  mockFlow = 'backup'
  mockExistingIdentity = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  await act(async () => finishIdentityCheck(false))
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
})

it('backs up a recovered private key with accurate labels, export material, and attestation identity', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const key = PrivateKey.fromHex('01'.padStart(64, '0'))
  mockGetMnemonic.mockResolvedValue(null)
  mockGetRecoveredKey.mockResolvedValue(key.toWif())
  const screen = await renderScreen()

  expect(screen.getByText('save_recovery_phrase_heading')).toBeTruthy()
  await reveal(screen)
  expect(screen.getByText(key.toHex())).toBeTruthy()
  expect(screen.queryByText('Save these words')).toBeNull()
  expect(mockRecoverMnemonic).not.toHaveBeenCalled()
  await act(async () => fireEvent.press(screen.getByText('save')))
  expect(mockWriteFile).toHaveBeenCalledWith(expect.stringContaining(`\n${key.toHex()}\n`))
  expect(mockCreateFile).toHaveBeenCalledWith(expect.stringMatching(/^bsv-browser-recovery-key-.*\.txt$/), 'text/plain')
  expect(mockAttest).toHaveBeenCalledWith(key.toPublicKey().toString(), 'phrase')

  await act(async () => fireEvent.press(screen.getByText('copy')))
  expect(mockCopySecret).toHaveBeenCalledWith(key.toHex())
  await showAction(screen, 'backup_print_slices')
  await act(async () => fireEvent.press(screen.getByText('backup_print_slices')))
  expect(mockPrint).toHaveBeenCalledWith({ mnemonic: null, recoveredKeyWif: key.toWif(), appName: 'BSV Browser', brand: { markSvg: expect.stringContaining('<svg') } })
  // save and print attest; copy does not
  expect(mockAttest).toHaveBeenCalledTimes(2)
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(mockAttest).toHaveBeenCalledWith(key.toPublicKey().toString(), 'shares')
  expect(mockBack).toHaveBeenCalledTimes(1)
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  expect(mockSetRecoveredKey).not.toHaveBeenCalled()
  expect(mockBuildRecoveredKey).not.toHaveBeenCalled()
  expect(screen.queryByText('celebration')).toBeNull()
})

it('keeps existing locked identities away from the creation screen before the wallet builds', async () => {
  mockExistingIdentity = true
  const screen = await renderScreen()

  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
})

it('waits for secret migration and the storage identity check before rendering creation', async () => {
  mockSecretsReady = false
  const screen = await renderScreen()
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(mockHasStoredIdentity).not.toHaveBeenCalled()

  let resolveIdentity!: (exists: boolean) => void
  mockHasStoredIdentity.mockReturnValue(new Promise<boolean>(resolve => { resolveIdentity = resolve }))
  mockSecretsReady = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  expect(screen.queryByText('create_new_wallet')).toBeNull()

  await act(async () => resolveIdentity(true))
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
})

it('checks for an identity again when the user presses create', async () => {
  const screen = await renderScreen()
  mockExistingIdentity = true
  await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))

  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
  expect(mockGenerate).not.toHaveBeenCalled()
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
})

it('creates one fresh identity and only displays and builds the phrase after it is saved', async () => {
  let finishWrite!: (saved: boolean) => void
  mockCreateMnemonic.mockReturnValue(new Promise<boolean>(resolve => { finishWrite = resolve }))
  const screen = await renderScreen()
  const createButton = screen.getByText('create_new_wallet')

  await act(async () => {
    fireEvent.press(createButton)
    fireEvent.press(createButton)
  })
  expect(mockGenerate).toHaveBeenCalledTimes(1)
  expect(mockCreateMnemonic).toHaveBeenCalledTimes(1)
  expect(mockCreateMnemonic).toHaveBeenCalledWith(mockPhrase)
  expect(mockStoreMnemonic).not.toHaveBeenCalled()
  expect(screen.queryByText(mockPhrase)).toBeNull()
  expect(mockBuild).not.toHaveBeenCalled()
  expect(mockMarkPending).not.toHaveBeenCalled()

  await act(async () => jest.advanceTimersByTime(30_000))
  await act(async () => finishWrite(true))
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(14_999))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  expect(mockMarkPending).toHaveBeenCalledWith(mockIdentityKey)
  expect(mockBuild).toHaveBeenCalledWith(mockPhrase)
  expect(mockAttest).not.toHaveBeenCalled()

  screen.unmount()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockGenerate).toHaveBeenCalledTimes(1)
})

it('never displays or builds an unsaved phrase when the storage guard refuses creation', async () => {
  mockCreateMnemonic.mockResolvedValue(false)
  const screen = await renderScreen()
  await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))

  expect(screen.queryByText(mockPhrase)).toBeNull()
  expect(mockBuild).not.toHaveBeenCalled()
  expect(mockMarkPending).not.toHaveBeenCalled()
  expect(mockStoreMnemonic).not.toHaveBeenCalled()
})

it('builds the saved wallet when pending-backup metadata cannot be written', async () => {
  mockMarkPending.mockRejectedValueOnce(new Error('AsyncStorage unavailable'))
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const screen = await renderScreen()
    const create = screen.getByText('create_new_wallet')
    await act(async () => {
      fireEvent.press(create)
      fireEvent.press(create)
    })

    await reveal(screen)

    expect(screen.getByText('about')).toBeTruthy()
    expect(mockCreateMnemonic).toHaveBeenCalledTimes(1)
    expect(mockBuild).toHaveBeenCalledWith(mockPhrase)
    expect(mockGenerate).toHaveBeenCalledTimes(1)
    expect(mockStoreMnemonic).not.toHaveBeenCalled()
  } finally {
    warn.mockRestore()
  }
})

it('records a phrase backup when a generated wallet is confirmed without an export', async () => {
  const screen = await renderScreen()
  await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))
  expect(mockAttest).not.toHaveBeenCalled()
  await waitForHandwrittenBackup()
  await confirmBackup(screen)

  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
  expect(screen.getByText('celebration')).toBeTruthy()
  expect(mockBack).not.toHaveBeenCalled()
  expect(mockPrint).not.toHaveBeenCalled()
  expect(Directory.pickDirectoryAsync).not.toHaveBeenCalled()
})

it('records the shares medium when a generated wallet prints recovery shares', async () => {
  const screen = await renderScreen()
  await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))
  await showAction(screen, 'backup_print_slices')
  await act(async () => fireEvent.press(screen.getByText('backup_print_slices')))
  // The printed sheet is a permanent offline artefact and names the app that
  // can read it back, so the app name is part of the print contract.
  expect(mockPrint).toHaveBeenCalledWith({ mnemonic: mockPhrase, recoveredKeyWif: null, appName: 'BSV Browser', brand: { markSvg: expect.stringContaining('<svg') } })
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'shares')
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))

  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'shares')
})

it('keeps explicit import available without passing through fresh creation', async () => {
  mockFlow = 'import'
  mockExistingIdentity = true
  const screen = await renderScreen()
  expect(screen.queryByText('create_new_wallet')).toBeNull()
  expect(mockReplace).not.toHaveBeenCalled()

  fireEvent.changeText(screen.getByPlaceholderText('enter_recovery_words'), mockPhrase)
  await act(async () => fireEvent.press(screen.getAllByText('import_wallet')[1]))

  expect(mockStoreMnemonic).toHaveBeenCalledWith(mockPhrase)
  expect(mockBuild).toHaveBeenCalledWith(mockPhrase, { restoreFromBackup: true })
  expect(mockCreateMnemonic).not.toHaveBeenCalled()
  // Importing IS the proof of a backup, so the reminder must never nag for it.
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
})

it.each([
  ['phrase', () => mockPhrase, () => mockIdentityKey],
  [
    'hex key',
    () => PrivateKey.fromHex('01'.padStart(64, '0')).toHex(),
    () => PrivateKey.fromHex('01'.padStart(64, '0')).toPublicKey().toString()
  ]
])('rebuilds rather than no-ops when an imported %s replaces an auto-created wallet', async (_kind, value, identity) => {
  mockFlow = 'import'
  mockExistingIdentity = true
  mockWalletBuilt = true
  mockSetRecoveredKey.mockResolvedValue(true)
  const screen = await renderScreen()

  fireEvent.changeText(screen.getByPlaceholderText('enter_recovery_words'), value())
  await act(async () => fireEvent.press(screen.getAllByText('import_wallet')[1]))

  // buildWalletFrom* no-op once a wallet is already built, so the imported
  // secret would never take effect without the teardown-and-rebuild path.
  expect(mockRebuild).toHaveBeenCalledWith({ restoreFromBackup: true })
  expect(mockBuild).not.toHaveBeenCalled()
  expect(mockBuildRecoveredKey).not.toHaveBeenCalled()
  expect(mockAttest).toHaveBeenCalledWith(identity(), 'phrase')
})

describe('an import over an existing wallet replaces its identity', () => {
  const importedHex = '01'.padStart(64, '0')
  const importedHexIdentity = () => PrivateKey.fromHex(importedHex).toPublicKey().toString()
  const otherWif = () => PrivateKey.fromHex('02'.padStart(64, '0')).toWif()

  // The device keychain, and the toolbox's rebuild over it: WalletContext's
  // auto-build reads the mnemonic first and falls back to the recovered key
  // only when no mnemonic is stored.
  let keychain: { mnemonic?: string; recoveredKey?: string }
  let builtIdentity: string | undefined

  beforeEach(() => {
    mockFlow = 'import'
    mockExistingIdentity = true
    mockWalletBuilt = true
    builtIdentity = undefined
    mockStoreMnemonic.mockImplementation(async (phrase: string) => {
      keychain.mnemonic = phrase
      return true
    })
    mockSetRecoveredKey.mockImplementation(async (wif: string) => {
      keychain.recoveredKey = wif
      return true
    })
    mockDeleteMnemonic.mockImplementation(async () => {
      delete keychain.mnemonic
    })
    mockDeleteRecoveredKey.mockImplementation(async () => {
      delete keychain.recoveredKey
    })
    mockRebuild.mockImplementation(async () => {
      if (keychain.mnemonic) builtIdentity = mockRecoverMnemonic(keychain.mnemonic).identityKey
      else if (keychain.recoveredKey) builtIdentity = PrivateKey.fromWif(keychain.recoveredKey).toPublicKey().toString()
    })
  })

  async function importValue(value: string) {
    const screen = await renderScreen()
    fireEvent.changeText(screen.getByPlaceholderText('enter_recovery_words'), value)
    await act(async () => fireEvent.press(screen.getAllByText('import_wallet')[1]))
    return screen
  }

  it('a hex key imported over a phrase wallet becomes the identity the rebuild builds', async () => {
    keychain = { mnemonic: mockPhrase }
    await importValue(importedHex)

    expect(mockRebuild).toHaveBeenCalledWith({ restoreFromBackup: true })
    expect(builtIdentity).toBe(importedHexIdentity())
    expect(keychain).toEqual({ recoveredKey: PrivateKey.fromHex(importedHex).toWif() })
    expect(mockAttest).toHaveBeenCalledWith(importedHexIdentity(), 'phrase')
  })

  it('a phrase imported over a hex-key wallet leaves no stale key behind', async () => {
    keychain = { recoveredKey: otherWif() }
    await importValue(mockPhrase)

    expect(builtIdentity).toBe(mockIdentityKey)
    expect(keychain).toEqual({ mnemonic: mockPhrase })
  })

  it('keeps the existing secret when the new one is refused', async () => {
    keychain = { mnemonic: mockPhrase }
    mockSetRecoveredKey.mockResolvedValue(false)
    const { showAlert } = jest.requireMock('@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard')
    jest.mocked(showAlert).mockResolvedValue('cancel')
    await importValue(importedHex)

    expect(keychain).toEqual({ mnemonic: mockPhrase })
    expect(mockDeleteMnemonic).not.toHaveBeenCalled()
    expect(mockRebuild).not.toHaveBeenCalled()
  })
})


it('resets the handwritten delay when the screen is reopened and cleans up the old timer', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const setTimer = jest.spyOn(global, 'setTimeout')
  const clearTimer = jest.spyOn(global, 'clearTimeout')
  const first = await renderScreen()
  const timerIndex = setTimer.mock.calls.findIndex(call => call[1] === 15_000)
  const timer = setTimer.mock.results[timerIndex].value
  await act(async () => jest.advanceTimersByTime(10_000))
  first.unmount()
  expect(clearTimer).toHaveBeenCalledWith(timer)
  const reopened = await renderScreen()
  await act(async () => jest.advanceTimersByTime(14_999))
  expect(reopened.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(1))
  expect(reopened.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
})

it('resets confirmation on changed recovery material and rejects its previous Confirm handler', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  let previousButton = screen.getByRole('button', { name: 'Confirm' })
  while (!previousButton.props.onPress) previousButton = previousButton.parent!
  const previousConfirm = previousButton.props.onPress
  const key = PrivateKey.fromHex('02'.padStart(64, '0'))
  mockGetMnemonic.mockResolvedValue(null)
  mockGetRecoveredKey.mockResolvedValue(key.toWif())
  mockSecretsReady = false
  await act(async () => screen.rerender(<MnemonicScreen />))
  mockSecretsReady = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  await reveal(screen)
  expect(screen.getByText(key.toHex())).toBeTruthy()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => previousConfirm())
  expect(mockAttest).not.toHaveBeenCalled()
  await act(async () => jest.advanceTimersByTime(14_999))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => jest.advanceTimersByTime(1))
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(mockAttest).toHaveBeenCalledWith(key.toPublicKey().toString(), 'phrase')
})

it('resets confirmation when a reused screen leaves and returns to backup', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await waitForHandwrittenBackup()
  let previousButton = screen.getByRole('button', { name: 'Confirm' })
  while (!previousButton.props.onPress) previousButton = previousButton.parent!
  const previousConfirm = previousButton.props.onPress
  mockFlow = 'import'
  await act(async () => screen.rerender(<MnemonicScreen />))
  mockFlow = 'backup'
  mockExistingIdentity = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await act(async () => previousConfirm())
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()
  await waitForHandwrittenBackup()
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(mockAttest).not.toHaveBeenCalled()
})

it.each(['save', 'copy', 'backup_print_slices'])('ignores a pending %s completion after the backup session changes', async action => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishExport!: () => void
  if (action === 'save') {
    jest.mocked(Directory.pickDirectoryAsync).mockReturnValueOnce(new Promise<Directory>(resolve => {
      finishExport = () => resolve({ createFile: mockCreateFile } as unknown as Directory)
    }))
  } else if (action === 'copy') {
    mockCopySecret.mockReturnValueOnce(new Promise<boolean>(resolve => { finishExport = () => resolve(true) }))
  } else {
    mockPrint.mockReturnValueOnce(new Promise<{ ok: true }>(resolve => { finishExport = () => resolve({ ok: true }) }))
  }
  const screen = await renderScreen()
  await showAction(screen, action)
  await act(async () => { fireEvent.press(screen.getByText(action)) })
  mockFlow = 'import'
  await act(async () => screen.rerender(<MnemonicScreen />))
  mockFlow = 'backup'
  mockExistingIdentity = true
  await act(async () => screen.rerender(<MnemonicScreen />))
  await act(async () => finishExport())
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockWriteFile).not.toHaveBeenCalled()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  expect(mockBack).not.toHaveBeenCalled()
})

it.each(['save', 'copy', 'backup_print_slices'])('ignores a pending %s completion after unmount', async action => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  let finishExport!: () => void
  if (action === 'save') {
    jest.mocked(Directory.pickDirectoryAsync).mockReturnValueOnce(new Promise<Directory>(resolve => {
      finishExport = () => resolve({ createFile: mockCreateFile } as unknown as Directory)
    }))
  } else if (action === 'copy') {
    mockCopySecret.mockReturnValueOnce(new Promise<boolean>(resolve => { finishExport = () => resolve(true) }))
  } else {
    mockPrint.mockReturnValueOnce(new Promise<{ ok: true }>(resolve => { finishExport = () => resolve({ ok: true }) }))
  }
  const screen = await renderScreen()
  await showAction(screen, action)
  await act(async () => { fireEvent.press(screen.getByText(action)) })
  screen.unmount()
  await act(async () => finishExport())
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockWriteFile).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()
})


it('keeps the confirmation timer active when React replays effects in StrictMode', async () => {
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = render(<React.StrictMode><MnemonicScreen /></React.StrictMode>)
  await act(async () => {})
  await reveal(screen)
  expect(screen.getByText('about')).toBeTruthy()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await waitForHandwrittenBackup()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  expect(mockAttest).not.toHaveBeenCalled()
  await confirmBackup(screen)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')
})


it('requires Confirm to attest shares after Android opens its print dialog', async () => {
  jest.replaceProperty(Platform, 'OS', 'android')
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  expect(screen.queryByTestId('backup-confirmation-section')).toBeNull()
  await showAction(screen, 'backup_print_slices')
  await act(async () => fireEvent.press(screen.getByText('backup_print_slices')))
  expect(screen.getByTestId('backup-confirmation-section')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()
  await waitForHandwrittenBackup()
  expect(mockAttest).not.toHaveBeenCalled()
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm' })))
  expect(mockAttest).toHaveBeenCalledTimes(1)
  expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'shares')
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('does not attest when the user leaves after opening Android print', async () => {
  jest.replaceProperty(Platform, 'OS', 'android')
  mockFlow = 'backup'
  mockExistingIdentity = true
  const screen = await renderScreen()
  await showAction(screen, 'backup_print_slices')
  await act(async () => fireEvent.press(screen.getByText('backup_print_slices')))
  screen.unmount()
  expect(mockAttest).not.toHaveBeenCalled()
  expect(mockBack).not.toHaveBeenCalled()
})

describe('asks before secrets and keeps the phrase hidden until Show (wave 3E)', () => {
  it('hides the words of a saved wallet until Show, and asks first', async () => {
    mockFlow = 'backup'
    mockExistingIdentity = true
    const screen = render(<MnemonicScreen />)
    await act(async () => {})
    expect(screen.getByTestId('phrase-concealed')).toBeTruthy()
    expect(screen.queryByText('about')).toBeNull()
    // nothing to copy or save while hidden
    expect(screen.queryByText('copy')).toBeNull()
    mockReauth.mockResolvedValueOnce(false)
    await act(async () => fireEvent.press(screen.getByTestId('reveal-phrase')))
    expect(mockReauth).toHaveBeenCalledWith('sec2_show_phrase')
    expect(screen.queryByText('about')).toBeNull()
    await act(async () => fireEvent.press(screen.getByTestId('reveal-phrase')))
    expect(screen.getByText('about')).toBeTruthy()
    expect(screen.getByText('copy')).toBeTruthy()
  })

  it("doesn't ask again for a phrase made just now", async () => {
    const screen = render(<MnemonicScreen />)
    await act(async () => {})
    await act(async () => fireEvent.press(screen.getByText('create_new_wallet')))
    expect(screen.queryByText('about')).toBeNull()
    await act(async () => fireEvent.press(screen.getByTestId('reveal-phrase')))
    expect(mockReauth).not.toHaveBeenCalled()
    expect(screen.getByText('about')).toBeTruthy()
  })

  it('hides the words again when the app goes to the background', async () => {
    const { AppState } = jest.requireActual('react-native')
    let listener: ((state: string) => void) | undefined
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (state: string) => void) => {
      listener = fn
      return { remove: () => {} }
    }) as never)
    mockFlow = 'backup'
    mockExistingIdentity = true
    const screen = await renderScreen()
    expect(screen.getByText('about')).toBeTruthy()
    await act(async () => listener?.('background'))
    expect(screen.queryByText('about')).toBeNull()
    expect(screen.getByTestId('phrase-concealed')).toBeTruthy()
  })

  it('asks before printing shares or the emergency kit, and the kit counts as a backup', async () => {
    mockFlow = 'backup'
    mockExistingIdentity = true
    const screen = await renderScreen()
    mockReauth.mockClear()
    mockReauth.mockResolvedValueOnce(false)
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'sec_print_kit' })))
    expect(mockReauth).toHaveBeenCalledWith('sec_print_kit')
    expect(mockPrintKit).not.toHaveBeenCalled()
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'sec_print_kit' })))
    expect(mockPrintKit).toHaveBeenCalledWith(expect.objectContaining({ phrase: mockPhrase, identityKey: mockIdentityKey }))
    if (Platform.OS !== 'android') expect(mockAttest).toHaveBeenCalledWith(mockIdentityKey, 'phrase')

    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'backup_tab_slices' })))
    mockReauth.mockResolvedValueOnce(false)
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'backup_print_slices' })))
    expect(mockPrint).not.toHaveBeenCalled()
  })

  it('offers both try-out wallets beside Create and I already have a wallet', async () => {
    const screen = render(<MnemonicScreen />)
    await act(async () => {})
    await act(async () => fireEvent.press(screen.getByTestId('try-out-test')))
    expect(mockStartTryOut).toHaveBeenCalledWith('test')
    await act(async () => fireEvent.press(screen.getByTestId('try-out-main')))
    expect(mockStartTryOut).toHaveBeenCalledWith('main')
  })
})
