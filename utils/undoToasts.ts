import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'
import {
  getDomainPermissions,
  resetDomainPermissions,
  setDomainPermission,
  type PermissionType
} from '@/utils/permissionsManager'

/** After pinning or unpinning: say which, and offer Undo. */
export function pinToast(pinnedNow: boolean, undo: () => void) {
  showToast(pinnedNow ? i18n.t('pinned_to_start') : i18n.t('unpinned_from_start'), {
    type: 'success',
    action: { label: i18n.t('undo'), onPress: undo }
  })
}

/** Reset a site's permissions, keeping a copy so Undo can put them back. */
export async function resetSitePermissionsWithUndo(domain: string, after?: () => void) {
  const before = await getDomainPermissions(domain)
  await resetDomainPermissions(domain)
  after?.()
  if (!Object.keys(before).length) return
  showToast(i18n.t('site_permissions_reset_done'), {
    type: 'success',
    action: {
      label: i18n.t('undo'),
      onPress: async () => {
        for (const [permission, state] of Object.entries(before)) {
          if (state) await setDomainPermission(domain, permission as PermissionType, state)
        }
        after?.()
      }
    }
  })
}
