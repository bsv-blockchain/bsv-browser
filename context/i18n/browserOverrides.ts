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
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Sign in on desktop",
    // wallet screens, in the browser's sentence case
    add_bookmark: 'Add bookmark',
    add_provider: 'Add provider',
    arc_api_token: 'API token',
    arc_endpoint: 'ARC endpoint',
    arc_reset_default: 'Reset to default',
    back_to_homepage: 'Back to homepage',
    backup_wallet_keys: 'Back up wallet keys',
    biometric_advisory_title: 'Secure your wallet',
    biometric_load_wallet: 'Securely load your wallet',
    biometric_store_wallet: 'Securely store your wallet',
    bsv_network: 'BSV network',
    confirm_delete: 'Confirm delete',
    connect_to_app: 'Connect to app',
    contact_copy_identifier: 'Copy identifier',
    contact_new_title: 'New contact',
    copy_secret_words: 'Copy secret words',
    copy_to_clipboard: 'Copy to clipboard',
    create_new_wallet: 'Create new wallet',
    delete_wallet: 'Delete wallet',
    delete_wallet_confirm: 'Delete wallet',
    delete_wallet_failed_title: 'Delete wallet failed',
    display_currency: 'Display currency',
    export_wallet_data: 'Export wallet data',
    get_provider_details: 'Get provider details',
    go_back: 'Go back',
    hide_advanced: 'Hide advanced',
    import_anyway: 'Import anyway',
    import_confirm_title: 'Import database',
    import_conflict_title: 'Database already exists',
    import_existing_wallet: 'Import existing wallet',
    import_invalid_file: 'Invalid backup file',
    import_invalid_input_title: 'Invalid input',
    import_oversized_file: 'Backup file too large',
    import_untrusted_file: 'Cannot import this backup',
    import_wallet: 'Import wallet',
    import_wallet_data: 'Import wallet data',
    invalid_qr_code: 'Invalid QR code',
    local_pay_request: 'Request payment',
    local_pay_send: 'Send payment',
    log_out: 'Log out',
    message_box_server: 'Message box server',
    nearby_advisory_title: 'Connecting nearby',
    open_settings: 'Open settings',
    print_recovery_keys: 'Print recovery keys',
    print_recovery_shares: 'Print recovery shares',
    profile_identifier_section: 'Your identifier',
    recipient_address: 'Recipient BSV address',
    reconnect_failed: 'Reconnect failed',
    recovery_phrase: 'Recovery key',
    save_recovery_phrase_btn: 'Save recovery key',
    save_recovery_phrase_heading: 'Save your recovery key',
    scan_backup_shares: 'Scan backup shares',
    scan_qr_code: 'Scan QR code',
    scan_shares_biometric_title: 'Biometric access required',
    scan_shares_camera_needed: 'Camera access needed',
    scan_shares_grant_camera: 'Grant camera access',
    send_max: 'Send max',
    send_payment: 'Send payment',
    show_advanced: 'Show advanced',
    trust_network: 'Trust network',
    tx_status_not_sent: 'Not sent',
    validate_details: 'Validate details',
    vault_hero_title: 'Secure holdings',
    wallet_data: 'Wallet data',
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
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "在电脑上登录",
    clear_all_tabs: '关闭所有标签页',
    enter_recovery_words: '输入 12–24 个恢复词'
  },
  hi: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "डेस्कटॉप पर साइन इन करें",
    clear_all_tabs: 'सभी टैब बंद करें',
    enter_recovery_words: 'अपने 12–24 रिकवरी शब्द दर्ज करें'
  },
  es: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Iniciar sesión en el ordenador",
    enter_recovery_words: 'Introduce tus 12–24 palabras de recuperación'
  },
  fr: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Se connecter sur ordinateur",
    enter_recovery_words: 'Saisissez vos 12 à 24 mots de récupération'
  },
  ar: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "تسجيل الدخول على الكمبيوتر",
    clear_all_tabs: 'إغلاق جميع علامات التبويب',
    enter_recovery_words: 'أدخل كلمات الاسترداد (من 12 إلى 24 كلمة)'
  },
  pt: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Entrar no computador",
    enter_recovery_words: 'Digite suas 12–24 palavras de recuperação'
  },
  bn: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "ডেস্কটপে সাইন ইন করুন",
    clear_all_tabs: 'সব ট্যাব বন্ধ করুন',
    enter_recovery_words: 'আপনার ১২–২৪টি পুনরুদ্ধার শব্দ লিখুন'
  },
  ru: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Вход на компьютере",
    enter_recovery_words: 'Введите 12–24 слова восстановления'
  },
  id: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Masuk di desktop",
    clear_all_tabs: 'Tutup semua tab',
    unbookmark: 'Hapus bookmark',
    enter_recovery_words: 'Masukkan 12–24 kata pemulihan Anda'
  },
  ja: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "パソコンでサインイン",
    enter_recovery_words: '12〜24語のリカバリーワードを入力'
  },
  pl: {
    // the wallet-relay screen (a website on a computer signs in by QR code), not Sign-ins
    connections: "Zaloguj się na komputerze",
    enter_recovery_words: 'Wpisz 12–24 słowa odzyskiwania'
  }
}
