/**
 * Browser-side corrections to strings the toolbox ships.
 *
 * Unlike the bundles in browserTranslations.ts (added without overwriting, so
 * the library's wording wins), these deliberately REPLACE the library's text
 * for the browser:
 *
 *   - sentence case for chrome labels, matching the rest of the browser UI
 *     (English only; the other catalogues already use their own conventions)
 *   - clear_all_tabs: the button closes tabs, and several languages said
 *     "clear"; it now matches its screen-reader label in every language
 *   - enter_recovery_words: import accepts 12 to 24 words, not only 12, and
 *     "mnemonic" is jargon
 *   - unbookmark / bug_report: verbs a person would say
 *
 * Fix these upstream in @bsv/expo-wallet-toolbox when it next updates, then
 * delete the matching lines here.
 */
export const browserOverrideResources: Record<string, Record<string, string>> = {
  en: {
    clear_all: 'Clear all',
    clear_all_tabs: 'Close all tabs',
    new_tab: 'New tab',
    find_in_page: 'Find in page',
    find_in_page_placeholder: 'Find in page',
    bug_report: 'Report a bug',
    unbookmark: 'Remove bookmark',
    enter_recovery_words: 'Enter your 12–24 recovery words'
  },
  zh: {
    clear_all_tabs: '关闭所有标签页',
    enter_recovery_words: '输入 12–24 个恢复词'
  },
  hi: {
    clear_all_tabs: 'सभी टैब बंद करें',
    enter_recovery_words: 'अपने 12–24 रिकवरी शब्द दर्ज करें'
  },
  es: {
    enter_recovery_words: 'Introduce tus 12–24 palabras de recuperación'
  },
  fr: {
    enter_recovery_words: 'Saisissez vos 12 à 24 mots de récupération'
  },
  ar: {
    clear_all_tabs: 'إغلاق جميع علامات التبويب',
    enter_recovery_words: 'أدخل كلمات الاسترداد (من 12 إلى 24 كلمة)'
  },
  pt: {
    enter_recovery_words: 'Digite suas 12–24 palavras de recuperação'
  },
  bn: {
    clear_all_tabs: 'সব ট্যাব বন্ধ করুন',
    enter_recovery_words: 'আপনার ১২–২৪টি পুনরুদ্ধার শব্দ লিখুন'
  },
  ru: {
    enter_recovery_words: 'Введите 12–24 слова восстановления'
  },
  id: {
    clear_all_tabs: 'Tutup semua tab',
    unbookmark: 'Hapus bookmark',
    enter_recovery_words: 'Masukkan 12–24 kata pemulihan Anda'
  },
  ja: {
    enter_recovery_words: '12〜24語のリカバリーワードを入力'
  },
  pl: {
    enter_recovery_words: 'Wpisz 12–24 słowa odzyskiwania'
  }
}
