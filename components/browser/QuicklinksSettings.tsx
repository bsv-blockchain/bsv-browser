/**
 * Settings → Search keywords: Raycast-style quicklinks. Type a keyword, a
 * space and a query in the address bar ("g bitcoin", "wiki satoshi") to search
 * that site directly. The search engines the browser knows come built in;
 * add your own with %s where the query goes.
 */
import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import quicklinksStore from '@/stores/quicklinksStore'
import { EmptyState } from '@/components/art/EmptyState'
import { QuicklinkArt } from '@/components/art/QuicklinkArt'

function QuicklinksSettingsBase() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [keyword, setKeyword] = useState('')
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = () => {
    const err = quicklinksStore.add(keyword, label, url)
    setError(err)
    if (err) return
    showToast(t('quicklink_added', { keyword: keyword.trim().toLowerCase() }), { type: 'success' })
    setKeyword('')
    setLabel('')
    setUrl('')
  }

  const remove = (k: string) => {
    const removed = quicklinksStore.custom.find(q => q.keyword === k)
    quicklinksStore.remove(k)
    if (removed)
      showToast(t('quicklink_removed', { keyword: k }), {
        action: {
          label: t('undo'),
          onPress: () => quicklinksStore.add(removed.keyword, removed.label, removed.urlTemplate)
        }
      })
  }

  const input = [
    styles.input,
    { backgroundColor: colors.fillTertiary, borderColor: colors.separator, color: colors.textPrimary }
  ]

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {quicklinksStore.custom.length === 0 ? (
        <EmptyState compact art={<QuicklinkArt />} title={t('quicklinks_none')} body={t('quicklinks_intro')} />
      ) : (
        <Text style={[styles.intro, { color: colors.textSecondary }]}>{t('quicklinks_intro')}</Text>
      )}

      {quicklinksStore.custom.length > 0 && (
        <GroupedSection header={t('quicklinks_yours')}>
          {quicklinksStore.custom.map((q, i) => (
            <ListRow
              key={q.keyword}
              label={q.label}
              value={q.keyword}
              showChevron={false}
              isLast={i === quicklinksStore.custom.length - 1}
              trailing={
                <TouchableOpacity
                  onPress={() => remove(q.keyword)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('quicklink_remove', { keyword: q.keyword })}
                  style={styles.trailing}
                >
                  <Text style={[styles.keyword, { color: colors.textSecondary }]}>{q.keyword}</Text>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </TouchableOpacity>
              }
            />
          ))}
        </GroupedSection>
      )}

      <GroupedSection header={t('quicklinks_add')} footer={error ? t(error) : t('quicklinks_add_hint')}>
        <View style={styles.form}>
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder={t('quicklink_keyword_placeholder')}
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={input}
            accessibilityLabel={t('quicklink_keyword')}
          />
          <TextInput
            value={label}
            onChangeText={setLabel}
            placeholder={t('quicklink_name_placeholder')}
            placeholderTextColor={colors.textSecondary}
            style={input}
            accessibilityLabel={t('quicklink_name')}
          />
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://example.com/search?q=%s"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={input}
            accessibilityLabel={t('quicklink_url')}
          />
          <TouchableOpacity
            onPress={add}
            disabled={!keyword.trim() || !url.trim()}
            style={[
              styles.addButton,
              { backgroundColor: colors.accent, opacity: !keyword.trim() || !url.trim() ? 0.4 : 1 }
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !keyword.trim() || !url.trim() }}
          >
            <Text style={[styles.addLabel, { color: colors.textOnAccent }]}>{t('quicklinks_add')}</Text>
          </TouchableOpacity>
        </View>
      </GroupedSection>

      <GroupedSection header={t('quicklinks_builtin')}>
        {quicklinksStore.all
          .filter(q => q.builtIn)
          .map((q, i, arr) => (
            <ListRow
              key={q.keyword}
              label={q.label}
              value={q.keyword}
              showChevron={false}
              isLast={i === arr.length - 1}
            />
          ))}
      </GroupedSection>
    </ScrollView>
  )
}

export const QuicklinksSettings = observer(QuicklinksSettingsBase)

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  intro: { ...typography.footnote, marginHorizontal: spacing.xl, marginBottom: spacing.md },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  keyword: { ...typography.subhead },
  form: { padding: spacing.md, gap: spacing.sm },
  input: {
    ...typography.body,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44
  },
  addButton: {
    minHeight: 44,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs
  },
  addLabel: { ...typography.headline }
})
