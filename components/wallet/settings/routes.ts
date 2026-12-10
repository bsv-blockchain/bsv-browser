/** Routes the wallet Settings tab (WalletSettingsTab) opens. Kept together so later work can find (and add to) them. */
export const WALLET_SETTINGS_ROUTES = {
  backup: '/auth/mnemonic?flow=backup',
  backupCheck: '/backup-check',
  devices: '/your-devices',
  profile: '/profile',
  identifier: '/identifier',
  trust: '/trust',
  connections: '/connections',
  walletAccess: '/wallet-access',
  blockedApps: '/blocked-apps',
  walletCheck: '/wallet-check',
  logs: '/logs',
  more: '/wallet-config',
  cloudBackup: '/wallet-config?section=backup',
  requestPermissions: '/payment-request-permissions'
} as const
