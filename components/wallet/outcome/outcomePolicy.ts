// Portable outcome policy. Keep this file identical in Browser and Desktop.
// The host supplies facts from the wallet. Never infer delivery from translated copy.
export type PaymentState = 'sent' | 'received' | 'paid' | 'confirming' | 'offline' | 'uncertain' | 'failed'
export interface OutcomeFacts {
  direction: 'sent' | 'received'
  verification?: 'pending' | 'verified' | 'not-credited'
  broadcast?: boolean
  uncertain?: boolean
  failed?: boolean
  merchantAccepted?: boolean
}

export function paymentState(facts: OutcomeFacts): PaymentState {
  if (facts.uncertain || facts.verification === 'not-credited') return 'uncertain'
  if (facts.failed) return 'failed'
  if (facts.verification === 'pending') return 'confirming'
  if (facts.broadcast === false) return 'offline'
  if (facts.direction === 'sent' && facts.merchantAccepted) return 'paid'
  return facts.direction
}

// A normal address createAction may omit sendWithResults. Respect explicit
// broadcast failures and avoid claiming success for an unrelated transaction.
export function addressOutcome(txid?: string, results?: { txid?: string; status?: string }[]) {
  if (!txid) return { uncertain: true }
  if (!results?.length) return {}
  const own = results.filter(r => r.txid?.toLowerCase() === txid.toLowerCase())
  if (own.length !== 1) return { uncertain: true }
  const status = own[0].status
  if (status === 'failed') return { broadcast: false }
  return status === 'sending' || status === 'unproven' ? {} : { uncertain: true }
}

export function completed(state: PaymentState) {
  return state === 'sent' || state === 'received' || state === 'paid'
}

export function suggestion(
  state: PaymentState,
  options: {
    backup?: boolean
    merchant?: boolean
    save?: boolean
    favourite?: boolean
    message?: boolean
    invite?: boolean
    split?: boolean
  }
) {
  if (!completed(state)) return null
  if (state === 'received' && options.backup) return 'backup'
  if (options.merchant) return 'receipt'
  if (options.save) return 'save'
  if (state === 'sent' && options.favourite) return 'favourite'
  if (state === 'sent' && options.message) return 'message'
  if (state === 'sent' && options.invite) return 'invite'
  if (state === 'sent' && options.split) return 'split'
  return null
}

// The payer covers any rounding remainder. A request is always reviewed separately.
export function splitShare(amount: number, people: number) {
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(people) || people < 2 || amount < people) return null
  return Math.floor(amount / people)
}

export const motion = { ring: 350, check: 200, feedback: 550, card: 700 }
export const gradient = ['#6558ED', '#1685E8', '#00AFB1', '#1DB978'] as const
export const checkPath = 'M26 45 L39 58 L62 32'
export const inviteUrl = 'https://mobile.bsvb.tech/'

// Keep the receipt vocabulary aligned across both hosts and their language variants.
const phrases = {
  en: [
    'Sent',
    'Received',
    'Paid',
    'Confirming payment',
    'Awaiting network',
    'Checking payment status',
    'Payment unsuccessful',
    'View payment details',
    'View receipt',
    'Split bill',
    'People including you',
    'Request one share',
    'Invite a friend',
    'Back up wallet',
    'Add to favourites',
    'Send message',
    'Save as a contact',
    'Do not pay again while the status is unclear.',
    'Copy invite link'
  ],
  de: [
    'Gesendet',
    'Erhalten',
    'Bezahlt',
    'Zahlung wird bestätigt',
    'Warte auf Netzwerk',
    'Zahlungsstatus wird geprüft',
    'Zahlung fehlgeschlagen',
    'Zahlungsdetails anzeigen',
    'Beleg ansehen',
    'Rechnung teilen',
    'Personen einschließlich dir',
    'Einen Anteil anfordern',
    'Freund einladen',
    'Wallet sichern',
    'Zu Favoriten hinzufügen',
    'Nachricht senden',
    'Kontakt speichern',
    'Zahle nicht erneut, solange der Status unklar ist.',
    'Einladungslink kopieren'
  ],
  is: [
    'Sent',
    'Móttekið',
    'Greitt',
    'Staðfesti greiðslu',
    'Bíð eftir tengingu',
    'Athuga stöðu greiðslu',
    'Greiðsla mistókst',
    'Skoða greiðslu',
    'Skoða kvittun',
    'Skipta reikningi',
    'Fjöldi með þér',
    'Biðja um einn hlut',
    'Bjóða vini',
    'Afrita veski',
    'Bæta við eftirlæti',
    'Senda skilaboð',
    'Vista tengilið',
    'Ekki greiða aftur meðan staðan er óljós.',
    'Afrita boðstengil'
  ],
  es: [
    'Enviado',
    'Recibido',
    'Pagado',
    'Confirmando pago',
    'Esperando conexión',
    'Comprobando el pago',
    'Pago fallido',
    'Ver detalles del pago',
    'Ver recibo',
    'Dividir cuenta',
    'Personas incluyéndote',
    'Solicitar una parte',
    'Invitar a un amigo',
    'Respaldar cartera',
    'Añadir a favoritos',
    'Enviar mensaje',
    'Guardar contacto',
    'No vuelvas a pagar hasta conocer el estado.',
    'Copiar enlace de invitación'
  ],
  fr: [
    'Envoyé',
    'Reçu',
    'Payé',
    'Confirmation en cours',
    'En attente du réseau',
    'Vérification du paiement',
    'Échec du paiement',
    'Détails du paiement',
    'Voir le reçu',
    'Partager la note',
    'Personnes, vous compris',
    'Demander une part',
    'Inviter un ami',
    'Sauvegarder le portefeuille',
    'Ajouter aux favoris',
    'Envoyer un message',
    'Enregistrer le contact',
    'Ne payez pas à nouveau tant que le statut est incertain.',
    'Copier le lien d’invitation'
  ],
  pt: [
    'Enviado',
    'Recebido',
    'Pago',
    'Confirmando pagamento',
    'Aguardando rede',
    'Verificando pagamento',
    'Falha no pagamento',
    'Ver detalhes do pagamento',
    'Ver recibo',
    'Dividir conta',
    'Pessoas incluindo você',
    'Solicitar uma parte',
    'Convidar um amigo',
    'Fazer backup da carteira',
    'Adicionar aos favoritos',
    'Enviar mensagem',
    'Salvar contato',
    'Não pague novamente enquanto o estado for incerto.',
    'Copiar link de convite'
  ],
  zh: [
    '已发送',
    '已收到',
    '已付款',
    '正在确认付款',
    '等待网络',
    '正在检查付款状态',
    '付款失败',
    '查看付款详情',
    '查看收据',
    '分摊账单',
    '人数（包括你）',
    '请求一份款项',
    '邀请好友',
    '备份钱包',
    '添加到收藏',
    '发送消息',
    '保存联系人',
    '状态未明时请勿重复付款。',
    '复制邀请链接'
  ],
  ja: [
    '送金しました',
    '受け取りました',
    '支払い完了',
    '支払いを確認中',
    'ネットワーク待ち',
    '支払い状況を確認中',
    '支払い失敗',
    '支払いの詳細',
    '領収書を表示',
    '割り勘',
    '自分を含む人数',
    '一人分を請求',
    '友達を招待',
    'ウォレットをバックアップ',
    'お気に入りに追加',
    'メッセージを送信',
    '連絡先に保存',
    '状況が判明するまで再度支払わないでください。',
    '招待リンクをコピー'
  ],
  hi: [
    'भेज दिया',
    'मिल गया',
    'भुगतान हुआ',
    'भुगतान की पुष्टि जारी है',
    'नेटवर्क की प्रतीक्षा है',
    'भुगतान की स्थिति जाँच रहे हैं',
    'भुगतान विफल',
    'भुगतान का विवरण',
    'रसीद देखें',
    'बिल बाँटें',
    'आप सहित लोगों की संख्या',
    'एक हिस्सा माँगें',
    'मित्र को बुलाएँ',
    'वॉलेट का बैकअप लें',
    'पसंदीदा में जोड़ें',
    'संदेश भेजें',
    'संपर्क सहेजें',
    'स्थिति साफ़ होने तक दोबारा भुगतान न करें।',
    'निमंत्रण लिंक कॉपी करें'
  ],
  bn: [
    'পাঠানো হয়েছে',
    'পেয়েছেন',
    'পরিশোধিত',
    'পেমেন্ট নিশ্চিত করা হচ্ছে',
    'নেটওয়ার্কের অপেক্ষায়',
    'পেমেন্টের অবস্থা যাচাই হচ্ছে',
    'পেমেন্ট ব্যর্থ',
    'পেমেন্টের বিবরণ',
    'রসিদ দেখুন',
    'বিল ভাগ করুন',
    'আপনিসহ মোট লোক',
    'এক ভাগ অনুরোধ করুন',
    'বন্ধুকে আমন্ত্রণ জানান',
    'ওয়ালেট ব্যাকআপ নিন',
    'প্রিয়তে যোগ করুন',
    'বার্তা পাঠান',
    'পরিচিতি সংরক্ষণ করুন',
    'অবস্থা স্পষ্ট না হওয়া পর্যন্ত আবার পেমেন্ট করবেন না।',
    'আমন্ত্রণ লিঙ্ক কপি করুন'
  ],
  ar: [
    'تم الإرسال',
    'تم الاستلام',
    'تم الدفع',
    'جارٍ تأكيد الدفع',
    'بانتظار الشبكة',
    'جارٍ التحقق من حالة الدفع',
    'تعذّر الدفع',
    'عرض تفاصيل الدفع',
    'عرض الإيصال',
    'تقسيم الفاتورة',
    'عدد الأشخاص بمن فيهم أنت',
    'طلب حصة واحدة',
    'دعوة صديق',
    'نسخ المحفظة احتياطيًا',
    'إضافة إلى المفضلة',
    'إرسال رسالة',
    'حفظ جهة الاتصال',
    'لا تدفع مرة أخرى حتى تتضح الحالة.',
    'نسخ رابط الدعوة'
  ],
  ru: [
    'Отправлено',
    'Получено',
    'Оплачено',
    'Подтверждаем платёж',
    'Ожидание сети',
    'Проверяем платёж',
    'Платёж не прошёл',
    'Детали платежа',
    'Показать чек',
    'Разделить счёт',
    'Человек, включая вас',
    'Запросить одну долю',
    'Пригласить друга',
    'Создать резервную копию',
    'В избранное',
    'Отправить сообщение',
    'Сохранить контакт',
    'Не платите повторно, пока статус не выяснен.',
    'Скопировать ссылку приглашения'
  ],
  id: [
    'Terkirim',
    'Diterima',
    'Dibayar',
    'Mengonfirmasi pembayaran',
    'Menunggu jaringan',
    'Memeriksa status pembayaran',
    'Pembayaran gagal',
    'Detail pembayaran',
    'Lihat tanda terima',
    'Bagi tagihan',
    'Jumlah orang termasuk Anda',
    'Minta satu bagian',
    'Undang teman',
    'Cadangkan dompet',
    'Tambahkan ke favorit',
    'Kirim pesan',
    'Simpan kontak',
    'Jangan bayar lagi selama status belum jelas.',
    'Salin tautan undangan'
  ],
  pl: [
    'Wysłano',
    'Otrzymano',
    'Zapłacono',
    'Potwierdzanie płatności',
    'Oczekiwanie na sieć',
    'Sprawdzanie płatności',
    'Płatność nieudana',
    'Szczegóły płatności',
    'Pokaż potwierdzenie',
    'Podziel rachunek',
    'Liczba osób razem z Tobą',
    'Poproś o jedną część',
    'Zaproś znajomego',
    'Utwórz kopię portfela',
    'Dodaj do ulubionych',
    'Wyślij wiadomość',
    'Zapisz kontakt',
    'Nie płać ponownie, dopóki status jest nieznany.',
    'Kopiuj link zaproszenia'
  ]
} as const

export function outcomeCopy(language?: string) {
  const locale = language?.toLowerCase().split(/[-_]/)[0] as keyof typeof phrases
  const [
    sent,
    received,
    paid,
    confirming,
    offline,
    uncertain,
    failed,
    details,
    receipt,
    split,
    people,
    request,
    invite,
    backup,
    favourite,
    message,
    save,
    wait,
    copyInvite
  ] = phrases[locale] ?? phrases.en
  return {
    sent,
    received,
    paid,
    confirming,
    offline,
    uncertain,
    failed,
    details,
    receipt,
    split,
    people,
    request,
    invite,
    backup,
    favourite,
    message,
    save,
    wait,
    copyInvite
  }
}
