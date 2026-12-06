import type { TFunction } from 'i18next'
import type { PermissionType } from '@/utils/permissionsManager'

/**
 * The name a person knows a site permission by ("Camera", not "CAMERA").
 * Shared by the permission prompt and Settings → Site permissions so both say
 * the same thing. Uncommon Android permissions fall back to a tidied enum name.
 */
export function permissionLabel(permission: PermissionType, t: TFunction): string {
  switch (permission) {
    case 'CAMERA':
      return t('permission_camera')
    case 'RECORD_AUDIO':
      return t('permission_microphone')
    case 'NOTIFICATIONS':
      return t('notifications')
    case 'ACCESS_FINE_LOCATION':
    case 'ACCESS_COARSE_LOCATION':
      return t('permission_location')
    default:
      return permission
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase())
  }
}
