import React, { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useUserAvatarIcon, useWallet } from '@bsv/expo-wallet-toolbox'
import ProfileSwitcherPopover from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileSwitcherPopover'

/**
 * The profile switcher for a long press on the wallet bar's profile tab: the same card the
 * top-left avatar opens (the toolbox's ProfileButton), hanging from where that avatar sits, so
 * both ways in look the same. One host in the wallet's layout; openProfileSwitcher() shows it.
 */
let request: (() => void) | null = null

/** Show the profile switcher (from the wallet bar's profile tab). */
export function openProfileSwitcher() {
  request?.()
}

/** How long the card's fade-out takes before a switch may present its cover (as ProfileButton). */
const CARD_FADE_MS = 280

export function ProfileSwitcherHost() {
  const insets = useSafeAreaInsets()
  const avatar = useUserAvatarIcon()
  const { profilesSupported, profiles, activeProfile, switchProfile, addProfile, walletBuilding, switchingProfile } =
    useWallet()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const show = () => (profilesSupported ? setOpen(true) : router.push('/profile' as never))
    request = show
    return () => {
      if (request === show) request = null
    }
  }, [profilesSupported])

  const run = (action: () => Promise<void>) => {
    setOpen(false)
    setTimeout(() => {
      action().catch(err => console.warn('[ProfileSwitcherHost] profile action failed:', err))
    }, CARD_FADE_MS)
  }

  if (!profilesSupported) return null
  return (
    <ProfileSwitcherPopover
      visible={open}
      onClose={() => setOpen(false)}
      // Where the headers' top-left avatar is: a 34pt disc in a 50pt header row.
      anchor={{ x: 16, y: insets.top + 8, height: 34 }}
      profiles={profiles}
      active={activeProfile}
      avatar={avatar}
      busy={walletBuilding || switchingProfile}
      onSelect={n => run(() => switchProfile(n))}
      onOpenProfile={() => {
        setOpen(false)
        router.push('/profile' as never)
      }}
      onManage={() => {
        setOpen(false)
        router.push('/manage-profiles' as never)
      }}
      onAdd={() => run(addProfile)}
    />
  )
}
