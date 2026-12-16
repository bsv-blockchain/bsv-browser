/**
 * Edit a bookmark: its name, address and folder. Existing folders are offered
 * as chips; typing a new name creates one. With `addFavourite` it adds a site to the start
 * page's favourites instead (the + tile): just a name and an address.
 */
import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import bookmarkStore from '@/stores/BookmarkStore'
import { hostOf, isValidUrl } from '@/utils/generalHelpers'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

function BookmarkEditorBase({
  url,
  onDone,
  addFavourite
}: {
  url: string
  onDone: () => void
  addFavourite?: boolean
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const original = bookmarkStore.bookmarks.find(b => b.url === url)
  const [title, setTitle] = useState(original?.title ?? '')
  const [address, setAddress] = useState(original?.url ?? url)
  const [folder, setFolder] = useState(original?.folder ?? '')
  const [error, setError] = useState(false)

  if (!original && !addFavourite) return null

  const save = () => {
    let next = address.trim()
    if (next && !/^https?:\/\//i.test(next)) next = 'https://' + next
    if (!isValidUrl(next)) {
      setError(true)
      return
    }
    if (addFavourite) {
      bookmarkStore.addFavourite(title.trim() || hostOf(next), next)
      showToast(t('favourite_added'), { type: 'success' })
    } else {
      bookmarkStore.updateBookmark(url, { title, url: next, folder })
      showToast(t('bookmark_saved'), { type: 'success' })
    }
    onDone()
  }

  const input = [styles.input, { backgroundColor: colors.fill, color: colors.textPrimary }]

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('bookmark_name')}</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        style={input}
        placeholder={addFavourite ? t('favourite_name_placeholder') : undefined}
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={t('bookmark_name')}
      />

      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('bookmark_address')}</Text>
      <TextInput
        value={address}
        onChangeText={v => {
          setAddress(v)
          setError(false)
        }}
        style={input}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        autoFocus={addFavourite}
        placeholder={addFavourite ? 'example.com' : undefined}
        placeholderTextColor={colors.textSecondary}
        onSubmitEditing={addFavourite ? save : undefined}
        accessibilityLabel={t('bookmark_address')}
      />
      {error ? <Text style={[styles.error, { color: colors.error }]}>{t('bookmark_address_invalid')}</Text> : null}

      {addFavourite ? null : (
        <>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('bookmark_folder')}</Text>
          <TextInput
            value={folder}
            onChangeText={setFolder}
            placeholder={t('bookmark_folder_none')}
            placeholderTextColor={colors.textSecondary}
            style={input}
            accessibilityLabel={t('bookmark_folder')}
          />
          {bookmarkStore.folders.length > 0 ? (
            <View style={styles.chips}>
              {bookmarkStore.folders.map(f => {
                const on = f === folder.trim()
                return (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFolder(on ? '' : f)}
                    style={[styles.chip, { backgroundColor: on ? colors.accent : colors.fill }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, { color: on ? colors.textOnAccent : colors.textPrimary }]}>{f}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          ) : null}
        </>
      )}

      <View style={styles.buttons}>
        <Button label={t('cancel')} variant="secondary" onPress={onDone} style={styles.button} />
        <Button label={addFavourite ? t('favourite_add_button') : t('save')} onPress={save} style={styles.button} />
      </View>
    </ScrollView>
  )
}

export const BookmarkEditor = observer(BookmarkEditorBase)

const styles = StyleSheet.create({
  content: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  label: { ...typography.footnote, fontWeight: '600', marginBottom: spacing.xs, marginTop: spacing.md },
  input: {
    ...typography.body,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44
  },
  error: { ...typography.footnote, marginTop: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm },
  chip: { paddingHorizontal: spacing.md, minHeight: 32, justifyContent: 'center', borderRadius: radii.pill },
  chipText: { ...typography.subhead },
  buttons: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  button: { flex: 1 }
})
