import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { PROFILE_COLORS, contrastRatio, mixColor } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { useProfileColor } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'

/**
 * The open profile's colour, for the wallet bar's selected tab and the profile tab's ring, so the
 * profile you're in shows at a glance (most of all right after a switch). Pulled toward the text
 * colour until it reads on the bar (3:1, the bar's icons and labels are large enough for that).
 */
export function useProfileTint(): string {
  const { activeProfile } = useWallet()
  const { colors } = useTheme()
  const base = PROFILE_COLORS[useProfileColor(activeProfile)]
  let tint = base
  for (let step = 1; step <= 4 && contrastRatio(tint, colors.chromeSolid) < 3; step++) {
    tint = mixColor(base, colors.textPrimary, step * 0.2)
  }
  return tint
}
