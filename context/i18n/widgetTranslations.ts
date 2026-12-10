/**
 * The app-icon quick actions and the home-screen widget (the phone's version of desktop's tray
 * menu, PR #158). Desktop's tray wording in all 12 languages; Pay, Get paid, Scan and
 * "Available balance" come from the toolbox's own keys. Merged into the same i18next bundle in
 * browserTranslations.ts. The widget gets these words through its snapshot
 * (utils/widgetSnapshot.ts), so it speaks the app's language, not only the phone's.
 */
export const widgetResources: Record<string, Record<string, string>> = {
  en: {
    qa_copy_payment_link: "Copy payment link",
    qa_payment_link_copied: "Payment link copied",
    widget_locked: "Wallet locked",
    widget_locked_hint: "Unlock to see your balance and pay",
    widget_balance_hidden: "Balance hidden",
    widget_open: "Open BSV Browser",
  },
  zh: {
    qa_copy_payment_link: "复制收款链接",
    qa_payment_link_copied: "付款链接已复制",
    widget_locked: "钱包已锁定",
    widget_locked_hint: "解锁以查看余额和付款",
    widget_balance_hidden: "余额已隐藏",
    widget_open: "打开 BSV Browser",
  },
  hi: {
    qa_copy_payment_link: "भुगतान लिंक कॉपी करें",
    qa_payment_link_copied: "भुगतान लिंक कॉपी हुआ",
    widget_locked: "वॉलेट लॉक है",
    widget_locked_hint: "बैलेंस देखने और भुगतान करने के लिए अनलॉक करें",
    widget_balance_hidden: "बैलेंस छिपा है",
    widget_open: "BSV Browser खोलें",
  },
  es: {
    qa_copy_payment_link: "Copiar enlace de pago",
    qa_payment_link_copied: "Enlace de pago copiado",
    widget_locked: "Cartera bloqueada",
    widget_locked_hint: "Desbloquea para ver tu saldo y pagar",
    widget_balance_hidden: "Saldo oculto",
    widget_open: "Abrir BSV Browser",
  },
  fr: {
    qa_copy_payment_link: "Copier le lien de paiement",
    qa_payment_link_copied: "Lien de paiement copié",
    widget_locked: "Portefeuille verrouillé",
    widget_locked_hint: "Déverrouillez pour voir votre solde et payer",
    widget_balance_hidden: "Solde masqué",
    widget_open: "Ouvrir BSV Browser",
  },
  ar: {
    qa_copy_payment_link: "نسخ رابط الدفع",
    qa_payment_link_copied: "تم نسخ رابط الدفع",
    widget_locked: "المحفظة مقفلة",
    widget_locked_hint: "افتح القفل لرؤية رصيدك والدفع",
    widget_balance_hidden: "الرصيد مخفي",
    widget_open: "فتح BSV Browser",
  },
  pt: {
    qa_copy_payment_link: "Copiar link de pagamento",
    qa_payment_link_copied: "Link de pagamento copiado",
    widget_locked: "Carteira bloqueada",
    widget_locked_hint: "Desbloqueie para ver o saldo e pagar",
    widget_balance_hidden: "Saldo oculto",
    widget_open: "Abrir o BSV Browser",
  },
  bn: {
    qa_copy_payment_link: "পেমেন্ট লিংক কপি করুন",
    qa_payment_link_copied: "পেমেন্ট লিঙ্ক কপি হয়েছে",
    widget_locked: "ওয়ালেট লক করা আছে",
    widget_locked_hint: "ব্যালেন্স দেখতে ও পেমেন্ট করতে আনলক করুন",
    widget_balance_hidden: "ব্যালেন্স লুকানো",
    widget_open: "BSV Browser খুলুন",
  },
  ru: {
    qa_copy_payment_link: "Копировать ссылку для оплаты",
    qa_payment_link_copied: "Платёжная ссылка скопирована",
    widget_locked: "Кошелёк заблокирован",
    widget_locked_hint: "Разблокируйте, чтобы видеть баланс и платить",
    widget_balance_hidden: "Баланс скрыт",
    widget_open: "Открыть BSV Browser",
  },
  id: {
    qa_copy_payment_link: "Salin tautan pembayaran",
    qa_payment_link_copied: "Tautan pembayaran disalin",
    widget_locked: "Dompet terkunci",
    widget_locked_hint: "Buka kunci untuk melihat saldo dan membayar",
    widget_balance_hidden: "Saldo disembunyikan",
    widget_open: "Buka BSV Browser",
  },
  ja: {
    qa_copy_payment_link: "支払いリンクをコピー",
    qa_payment_link_copied: "支払いリンクをコピーしました",
    widget_locked: "ウォレットはロック中",
    widget_locked_hint: "ロックを解除すると残高の確認と支払いができます",
    widget_balance_hidden: "残高は非表示",
    widget_open: "BSV Browserを開く",
  },
  pl: {
    qa_copy_payment_link: "Kopiuj link do płatności",
    qa_payment_link_copied: "Skopiowano link płatniczy",
    widget_locked: "Portfel zablokowany",
    widget_locked_hint: "Odblokuj, aby zobaczyć saldo i płacić",
    widget_balance_hidden: "Saldo ukryte",
    widget_open: "Otwórz BSV Browser",
  },
}
