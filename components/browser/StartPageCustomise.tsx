import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import startPagePrefsStore, { START_SECTIONS, type StartSection } from '@/stores/startPagePrefsStore'

/**
 * Customise start page (Safari's pattern): each section on or off. A page of the browser's sheet
 * (SheetRouter, 'start-customise'), so it opens above the address bar and toolbar.
 */
export const StartPageCustomiseList = observer(function StartPageCustomiseList() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const label: Record<StartSection, string> = {
    stats: t('start_section_stats'),
    favourites: t('favourites'),
    frequent: t('frequently_visited'),
    recent: t('recently_closed'),
    apps: t('a11y_page_apps'),
    background: t('start_section_background')
  }
  const icon: Record<StartSection, React.ComponentProps<typeof SwitchRow>['icon']> = {
    stats: 'stats-chart-outline',
    favourites: 'pin-outline',
    frequent: 'time-outline',
    recent: 'arrow-undo-outline',
    apps: 'apps-outline',
    background: 'color-palette-outline'
  }
  return (
    <View style={styles.body}>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('start_customise_hint')}</Text>
      <GroupedSection>
        {START_SECTIONS.map((s, i) => (
          <SwitchRow
            key={s}
            label={label[s]}
            icon={icon[s]}
            value={startPagePrefsStore.shows(s)}
            onChange={v => startPagePrefsStore.set(s, v)}
            isLast={i === START_SECTIONS.length - 1}
          />
        ))}
      </GroupedSection>
      {startPagePrefsStore.hiddenSites.length > 0 ? (
        <GroupedSection>
          <ListRow
            label={t('start_show_hidden', { count: startPagePrefsStore.hiddenSites.length })}
            icon="eye-outline"
            onPress={startPagePrefsStore.showHiddenSites}
            showChevron={false}
            isLast
          />
        </GroupedSection>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  body: { paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  hint: { ...typography.footnote, textAlign: 'center', marginBottom: spacing.md, marginHorizontal: spacing.xl }
})
