import React, { useRef, useState } from 'react'
import { Image, View, Text, StyleSheet, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'
import { useHaptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, radii, typography, hitTargets } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { PermissionType } from '@/utils/permissionsManager'
import { permissionLabel } from '@/utils/permissionLabels'

interface PermissionModalProps {
  visible: boolean
  domain: string
  permission: PermissionType
  /** remember false = "Just this time": the site asks again next time */
  onDecision: (granted: boolean, remember?: boolean) => void
  /** the requesting page was loaded over http:// */
  insecure?: boolean
}

/**
 * The prompt's title and line, iOS-style ("Allow camera access?" /
 * "example.com wants to use your camera."). The common permissions get their
 * own sentences, which read naturally in every language; anything rarer
 * falls back to naming the permission.
 */
function promptCopyKeys(permission: PermissionType): { title: string; body: string } {
  switch (permission) {
    case 'CAMERA':
      return { title: 'permission_title_camera', body: 'permission_body_camera' }
    case 'RECORD_AUDIO':
      return { title: 'permission_title_microphone', body: 'permission_body_microphone' }
    case 'NOTIFICATIONS':
      return { title: 'permission_title_notifications', body: 'permission_body_notifications' }
    case 'ACCESS_FINE_LOCATION':
    case 'ACCESS_COARSE_LOCATION':
      return { title: 'permission_title_location', body: 'permission_body_location' }
    default:
      return { title: 'permission_title_other', body: 'permission_body_other' }
  }
}

function iconForPermission(permission: PermissionType): React.ComponentProps<typeof Ionicons>['name'] {
  switch (permission) {
    case 'CAMERA':
      return 'camera'
    case 'RECORD_AUDIO':
      return 'mic'
    case 'NOTIFICATIONS':
      return 'notifications'
    case 'ACCESS_FINE_LOCATION':
    case 'ACCESS_COARSE_LOCATION':
      return 'location'
    default:
      return 'shield-checkmark'
  }
}

/**
 * The browser's own permission prompt (camera, microphone, location,
 * notifications), laid out like the wallet's PermissionSheet: who is asking,
 * the question, one line on what it means, how long it applies, then the two
 * choices. An http:// page gets a "Not secure" warning first.
 */
const PermissionModal: React.FC<PermissionModalProps> = ({
  visible,
  domain,
  permission,
  onDecision,
  insecure = false
}) => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const haptics = useHaptics()
  // Guard against double-fire: once onDecision is called, further calls are no-ops
  // until the component remounts (parent uses key={pendingPermission}).
  const decidedRef = useRef(false)
  const [remember, setRemember] = useState(true)
  const [faviconFailed, setFaviconFailed] = useState(false)

  const decide = (granted: boolean) => {
    if (decidedRef.current) return
    decidedRef.current = true
    if (granted) {
      haptics.confirm()
    } else {
      haptics.warning()
    }
    onDecision(granted, remember)
  }

  const copy = promptCopyKeys(permission)

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        // Swiped away: no for now, but not remembered, and never silent.
        if (!decidedRef.current) {
          decidedRef.current = true
          showToast(t('perm_not_allowed'))
          onDecision(false, false)
        }
      }}
      fitContent
    >
      <View style={styles.body}>
        {/* Who is asking */}
        <View style={styles.siteRow}>
          <View
            style={[styles.favicon, { backgroundColor: colors.surfaceSunken, borderColor: colors.surfaceSunkenBorder }]}
          >
            <Text style={[styles.faviconLetter, { color: colors.textSecondary }]}>
              {(domain[0] ?? '?').toUpperCase()}
            </Text>
            {!faviconFailed ? (
              <Image
                source={{ uri: `https://${domain}/favicon.ico` }}
                style={styles.faviconImage}
                onError={() => setFaviconFailed(true)}
              />
            ) : null}
          </View>
          <Text style={[styles.site, { color: colors.textPrimary }]} numberOfLines={1}>
            {domain}
          </Text>
          <Ionicons name={iconForPermission(permission)} size={20} color={colors.textSecondary} />
        </View>

        {insecure && (
          <View
            style={[styles.warning, { backgroundColor: colors.warning + '1A', borderColor: colors.warning + '40' }]}
            accessibilityRole="alert"
          >
            <Ionicons name="warning-outline" size={18} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.warningTitle, { color: colors.warning }]}>{t('perm_not_secure_title')}</Text>
              <Text style={[styles.warningBody, { color: colors.textPrimary }]}>{t('perm_not_secure_body')}</Text>
            </View>
          </View>
        )}

        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          {t(copy.title)}
        </Text>
        <Text style={[styles.message, { color: colors.textSecondary }]}>
          {t(copy.body, { domain, permission: permissionLabel(permission, t) })}
        </Text>

        {/* How long it applies */}
        <View style={[styles.scopeRow, { backgroundColor: colors.surfaceSunken }]} accessibilityRole="radiogroup">
          {[
            { key: false, label: t('perm_scope_once') },
            { key: true, label: t('perm_scope_always') }
          ].map(opt => {
            const selected = remember === opt.key
            return (
              <TouchableOpacity
                key={String(opt.key)}
                onPress={() => setRemember(opt.key)}
                style={[
                  styles.scopeOption,
                  selected && { backgroundColor: colors.surfaceRaised, borderColor: colors.surfaceRaisedBorder }
                ]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
              >
                <Text style={[styles.scopeText, { color: selected ? colors.textPrimary : colors.textSecondary }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        {/* The choice */}
        <View style={styles.buttonRow}>
          <PressableScale
            style={[
              styles.buttonDeny,
              {
                backgroundColor: colors.surfaceRaised,
                borderColor: colors.surfaceRaisedBorder,
                minHeight: hitTargets.minimum
              }
            ]}
            onPress={() => decide(false)}
          >
            <Text style={[styles.buttonDenyText, { color: colors.textPrimary }]}>{t('dont_allow')}</Text>
          </PressableScale>

          <PressableScale
            style={[styles.buttonAllow, { backgroundColor: colors.accent, minHeight: hitTargets.minimum }]}
            onPress={() => decide(true)}
          >
            <Text style={[styles.buttonAllowText, { color: colors.textOnAccent }]} numberOfLines={1}>
              {insecure ? t('perm_allow_anyway') : t('allow')}
            </Text>
          </PressableScale>
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl
  },
  siteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg
  },
  favicon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  faviconLetter: { fontSize: 17, fontWeight: '700' },
  faviconImage: { position: 'absolute', top: 8, left: 8, right: 8, bottom: 8, borderRadius: 4 },
  site: { flex: 1, fontSize: 15, fontWeight: '600' },
  warning: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg
  },
  warningTitle: { ...typography.subhead, fontWeight: '700' },
  warningBody: { ...typography.footnote, marginTop: 2 },
  title: {
    ...typography.title3,
    fontWeight: '700'
  },
  message: {
    ...typography.subhead,
    marginTop: spacing.xs
  },
  scopeRow: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radii.md,
    marginTop: spacing.lg
  },
  scopeOption: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md - 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent'
  },
  scopeText: { ...typography.footnote, fontWeight: '600', textAlign: 'center' },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
    width: '100%'
  },
  buttonDeny: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonDenyText: {
    ...typography.body
  },
  buttonAllow: {
    flex: 1,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonAllowText: {
    ...typography.body,
    fontWeight: '600'
  }
})

export default PermissionModal
