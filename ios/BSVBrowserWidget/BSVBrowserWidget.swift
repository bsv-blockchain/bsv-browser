import SwiftUI
import WidgetKit

// The home-screen widget, the phone's version of desktop's tray (PR #158).
//
// Small: the profile, then the balance (or "••••••" with Hide balance on, or "Wallet locked"
// with app lock on and the app not open). Medium: Pay, Get paid and Scan beside it. Every tap
// opens a bsv-browser://quick/… link the app runs after unlocking (hooks/useQuickActions.ts).
//
// It draws only the snapshot the app writes to the App Group (modules/widget-bridge,
// utils/widgetSnapshot.ts): text, a profile name and colour, and the words in the app's
// language. No key, no network, no wallet code here.

private let appGroup = "group.org.bsvassociation.browser"
private let snapshotKey = "widgetSnapshot"
private let hiddenAmount = "••••••"

// MARK: - Snapshot

struct WidgetLabels: Codable {
  var balance: String?
  var pay: String?
  var getPaid: String?
  var scan: String?
  var locked: String?
  var lockedHint: String?
  var hidden: String?
  var empty: String?
}

struct WidgetSnapshot: Codable {
  var state: String
  var balanceText: String?
  var secondaryText: String?
  var profileName: String?
  var profileColor: String?
  var networkLabel: String?
  var labels: WidgetLabels?

  static func load() -> WidgetSnapshot? {
    guard
      let json = UserDefaults(suiteName: appGroup)?.string(forKey: snapshotKey),
      let data = json.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
  }

  /// The widget gallery's picture: no real balance.
  static let preview = WidgetSnapshot(
    state: "balance",
    balanceText: "12,345 sats",
    secondaryText: nil,
    profileName: "BSV Browser",
    profileColor: "#2F6FDB",
    networkLabel: nil,
    labels: nil
  )
}

// MARK: - Words before the app has written any (then the snapshot's own)

private enum Fallback {
  static let words: [String: [String: String]] = [
    "en": ["open": "Open BSV Browser", "pay": "Pay", "getPaid": "Get paid", "scan": "Scan", "balance": "Available balance", "description": "See your balance and pay in one tap."],
    "zh": ["open": "打开 BSV Browser", "pay": "付款", "getPaid": "收款", "scan": "扫码", "balance": "可用余额", "description": "一眼查看余额，一键付款。"],
    "hi": ["open": "BSV Browser खोलें", "pay": "भुगतान करें", "getPaid": "भुगतान पाएं", "scan": "स्कैन करें", "balance": "उपलब्ध बैलेंस", "description": "अपना बैलेंस देखें और एक टैप में भुगतान करें।"],
    "es": ["open": "Abrir BSV Browser", "pay": "Pagar", "getPaid": "Cobrar", "scan": "Escanear", "balance": "Saldo disponible", "description": "Mira tu saldo y paga con un toque."],
    "fr": ["open": "Ouvrir BSV Browser", "pay": "Payer", "getPaid": "Recevoir", "scan": "Scanner", "balance": "Solde disponible", "description": "Voyez votre solde et payez en un geste."],
    "ar": ["open": "فتح BSV Browser", "pay": "ادفع", "getPaid": "استلم", "scan": "مسح", "balance": "الرصيد المتاح", "description": "اطّلع على رصيدك وادفع بلمسة واحدة."],
    "pt": ["open": "Abrir o BSV Browser", "pay": "Pagar", "getPaid": "Receber", "scan": "Escanear", "balance": "Saldo disponível", "description": "Veja o seu saldo e pague com um toque."],
    "bn": ["open": "BSV Browser খুলুন", "pay": "পেমেন্ট করুন", "getPaid": "পেমেন্ট নিন", "scan": "স্ক্যান", "balance": "উপলব্ধ ব্যালেন্স", "description": "আপনার ব্যালেন্স দেখুন আর এক ট্যাপে পেমেন্ট করুন।"],
    "ru": ["open": "Открыть BSV Browser", "pay": "Заплатить", "getPaid": "Получить", "scan": "Сканировать", "balance": "Доступный баланс", "description": "Баланс на виду и оплата в одно касание."],
    "id": ["open": "Buka BSV Browser", "pay": "Bayar", "getPaid": "Terima", "scan": "Pindai", "balance": "Saldo tersedia", "description": "Lihat saldo dan bayar dengan sekali ketuk."],
    "ja": ["open": "BSV Browserを開く", "pay": "支払う", "getPaid": "受け取る", "scan": "スキャン", "balance": "利用可能な残高", "description": "残高をひと目で確認し、ワンタップで支払えます。"],
    "pl": ["open": "Otwórz BSV Browser", "pay": "Zapłać", "getPaid": "Odbierz", "scan": "Skanuj", "balance": "Dostępne saldo", "description": "Sprawdź saldo i płać jednym dotknięciem."],
  ]

  static func text(_ key: String) -> String {
    let code = String((Locale.preferredLanguages.first ?? "en").prefix(2))
    return words[code]?[key] ?? words["en"]![key]!
  }
}

// MARK: - Timeline

struct BalanceEntry: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
}

struct BalanceProvider: TimelineProvider {
  func placeholder(in context: Context) -> BalanceEntry {
    BalanceEntry(date: Date(), snapshot: .preview)
  }

  func getSnapshot(in context: Context, completion: @escaping (BalanceEntry) -> Void) {
    completion(BalanceEntry(date: Date(), snapshot: context.isPreview ? .preview : WidgetSnapshot.load()))
  }

  /// One entry, never refreshed on a schedule: the app reloads the timeline after each write.
  func getTimeline(in context: Context, completion: @escaping (Timeline<BalanceEntry>) -> Void) {
    completion(Timeline(entries: [BalanceEntry(date: Date(), snapshot: WidgetSnapshot.load())], policy: .never))
  }
}

// MARK: - Views

private func quickURL(_ action: String) -> URL {
  URL(string: "bsv-browser://quick/\(action)")!
}

private extension Color {
  /// #RRGGBB, as the snapshot carries the profile colour.
  init?(hex: String?) {
    guard let hex, hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
    self.init(
      red: Double((value >> 16) & 0xFF) / 255,
      green: Double((value >> 8) & 0xFF) / 255,
      blue: Double(value & 0xFF) / 255
    )
  }
}

/// The app's monochrome tokens (toolbox core/theme/tokens.ts), light and dark.
struct Palette {
  let background: Color
  let text: Color
  let secondary: Color
  let fill: Color
  let accent: Color
  let onAccent: Color

  init(_ scheme: ColorScheme) {
    if scheme == .dark {
      background = Color(red: 0x22 / 255, green: 0x22 / 255, blue: 0x22 / 255)
      text = Color(red: 0xF5 / 255, green: 0xF5 / 255, blue: 0xF5 / 255)
      secondary = text.opacity(0.6)
      fill = Color.white.opacity(0.08)
      accent = text
      onAccent = Color(red: 0x11 / 255, green: 0x11 / 255, blue: 0x11 / 255)
    } else {
      background = .white
      text = Color(red: 0x11 / 255, green: 0x11 / 255, blue: 0x11 / 255)
      secondary = text.opacity(0.68)
      fill = text.opacity(0.07)
      accent = text
      onAccent = .white
    }
  }
}

struct BalanceColumn: View {
  let snapshot: WidgetSnapshot?
  let palette: Palette

  var body: some View {
    let s = snapshot
    let labels = s?.labels
    var label: String?
    var figure: String
    var secondary: String?
    var big = true
    switch s?.state {
    case "balance":
      label = labels?.balance ?? Fallback.text("balance")
      figure = s?.balanceText ?? hiddenAmount
      secondary = s?.secondaryText
    case "hidden":
      label = labels?.balance ?? Fallback.text("balance")
      figure = hiddenAmount
      secondary = labels?.hidden
    case "locked":
      figure = labels?.locked ?? "BSV Browser"
      secondary = labels?.lockedHint
      big = false
    default:
      figure = "BSV Browser"
      secondary = labels?.empty ?? Fallback.text("open")
      big = false
    }

    return VStack(alignment: .leading, spacing: 2) {
      if let name = s?.profileName, !name.isEmpty {
        HStack(spacing: 6) {
          Circle()
            .fill(Color(hex: s?.profileColor) ?? palette.secondary)
            .frame(width: 8, height: 8)
          Text([name, s?.networkLabel].compactMap { $0 }.joined(separator: " · "))
            .font(.system(size: 13))
            .foregroundColor(palette.secondary)
            .lineLimit(1)
        }
      }
      Spacer(minLength: 4)
      if let label {
        Text(label)
          .font(.system(size: 12))
          .foregroundColor(palette.secondary)
          .lineLimit(1)
      }
      Text(figure)
        .font(.system(size: big ? 24 : 18, weight: .bold))
        .foregroundColor(palette.text)
        .lineLimit(2)
        .minimumScaleFactor(0.6)
      if let secondary {
        Text(secondary)
          .font(.system(size: 13))
          .foregroundColor(palette.secondary)
          .lineLimit(2)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

struct ActionButton: View {
  let title: String
  let systemImage: String
  let action: String
  let primary: Bool
  let palette: Palette

  var body: some View {
    Link(destination: quickURL(action)) {
      HStack(spacing: 8) {
        Image(systemName: systemImage)
          .font(.system(size: 13, weight: .semibold))
        Text(title)
          .font(.system(size: 14, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 14)
      .frame(maxWidth: .infinity, minHeight: 36, maxHeight: 44)
      .foregroundColor(primary ? palette.onAccent : palette.text)
      .background(Capsule().fill(primary ? palette.accent : palette.fill))
    }
  }
}

struct BalanceWidgetView: View {
  let entry: BalanceEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette(scheme)
    let labels = entry.snapshot?.labels
    let content = Group {
      if family == .systemMedium {
        HStack(spacing: 12) {
          BalanceColumn(snapshot: entry.snapshot, palette: palette)
          VStack(spacing: 8) {
            ActionButton(title: labels?.pay ?? Fallback.text("pay"), systemImage: "arrow.up.right", action: "pay", primary: true, palette: palette)
            ActionButton(title: labels?.getPaid ?? Fallback.text("getPaid"), systemImage: "arrow.down.left", action: "get-paid", primary: false, palette: palette)
            ActionButton(title: labels?.scan ?? Fallback.text("scan"), systemImage: "qrcode.viewfinder", action: "scan", primary: false, palette: palette)
          }
          .frame(width: 132)
        }
      } else {
        BalanceColumn(snapshot: entry.snapshot, palette: palette)
      }
    }
    .widgetURL(quickURL("wallet"))

    if #available(iOSApplicationExtension 17.0, *) {
      content.containerBackground(palette.background, for: .widget)
    } else {
      content
        .padding(16)
        .background(palette.background)
    }
  }
}

// MARK: - Widget

struct BalanceWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "BSVBrowserBalance", provider: BalanceProvider()) { entry in
      BalanceWidgetView(entry: entry)
    }
    .configurationDisplayName("BSV Browser")
    .description(Fallback.text("description"))
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct BSVBrowserWidgetBundle: WidgetBundle {
  var body: some Widget {
    BalanceWidget()
  }
}
