import AVFoundation
import ExpoModulesCore
import ObjectiveC
import UIKit
import WebKit

/// Hardware keyboard shortcuts for iPad (⌘T, ⌘W, ⌘L, …).
///
/// `KeyCommandsView` is a zero-size view placed anywhere in the screen (it
/// does not wrap content). When it joins a window it attaches its
/// UIKeyCommands to the window's root view controller, which sits in the
/// responder chain of every view, so the shortcuts work whether the address
/// bar, a web page or nothing at all has focus. The titles show in the
/// overlay iPadOS draws while ⌘ is held.
public class KeyCommandsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KeyCommands")

    // Settings → Clear browsing data → Cookies. react-native-webview's clearCache
    // removes caches and site storage but not cookies; this clears them from the
    // shared website data store and the URL loading system.
    AsyncFunction("clearCookies") { (promise: Promise) in
      DispatchQueue.main.async {
        HTTPCookieStorage.shared.removeCookies(since: Date(timeIntervalSince1970: 0))
        WKWebsiteDataStore.default().removeData(
          ofTypes: [WKWebsiteDataTypeCookies],
          modifiedSince: Date(timeIntervalSince1970: 0)
        ) {
          promise.resolve(true)
        }
      }
    }

    // Content and tracker blocking. WebKit's compiled content rules block matching
    // requests before they're made. react-native-webview doesn't expose them, so
    // the compiled list is attached to every WKWebView found in the app's windows
    // (applyContentRules runs as each page starts loading, covering new tabs).
    AsyncFunction("setContentRules") { (json: String?, promise: Promise) in
      DispatchQueue.main.async {
        guard let json = json, !json.isEmpty else {
          ContentBlocking.setRules(nil)
          promise.resolve(true)
          return
        }
        WKContentRuleListStore.default()?.compileContentRuleList(
          forIdentifier: "bsv-content-blocking",
          encodedContentRuleList: json
        ) { list, error in
          DispatchQueue.main.async {
            if let error = error {
              promise.reject("E_RULES", error.localizedDescription)
              return
            }
            ContentBlocking.setRules(list)
            promise.resolve(true)
          }
        }
      }
    }

    // Settings → Keep playing in the background. With the playback category (and the
    // audio background mode in Info.plist) a page's audio and video keep playing when the
    // app leaves the screen or the phone locks, and WebKit offers picture in picture.
    // The session isn't activated here: WebKit does that when a page starts playing,
    // so opening the app never stops music from another app.
    Function("setBackgroundAudio") { (enabled: Bool) in
      let session = AVAudioSession.sharedInstance()
      try? session.setCategory(enabled ? .playback : .soloAmbient, mode: .default, options: [])
    }

    // Page tools that must work without injecting script into the page: with Apple Pay on
    // (browsing without a wallet), react-native-webview refuses injectJavaScript, and any
    // script in the page's own world would switch Apple Pay off for that page.

    // Find in page: Safari's own find bar (UIFindInteraction, iOS 16+).
    AsyncFunction("presentFind") { (tag: Int, url: String) -> Bool in
      guard #available(iOS 16.0, *), let web = PageTools.webView(tag: tag, url: url, appContext: self.appContext) else {
        return false
      }
      web.isFindInteractionEnabled = true
      web.findInteraction?.presentFindNavigator(showingReplace: false)
      return true
    }.runOnQueue(.main)

    // Text size: WebKit's page zoom, as Safari's "aA" does (1 = the page's own size).
    AsyncFunction("setPageZoom") { (tag: Int, url: String, zoom: Double) -> Bool in
      guard let web = PageTools.webView(tag: tag, url: url, appContext: self.appContext) else { return false }
      let next = CGFloat(max(0.5, min(3.0, zoom)))
      if abs(web.pageZoom - next) < 0.001 { return true }
      let y = web.scrollView.contentOffset.y
      web.pageZoom = next
      // the relayout keeps the old sideways offset, leaving the page shifted: back to its left edge
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
        let left = -web.scrollView.adjustedContentInset.left
        web.scrollView.setContentOffset(CGPoint(x: left, y: y), animated: false)
      }
      return true
    }.runOnQueue(.main)

    // Read the page (reader view) from an isolated script world: the page can't see it and
    // Apple Pay stays available. The script's return value comes back as a string.
    AsyncFunction("evaluateIsolated") { (tag: Int, url: String, js: String, promise: Promise) in
      guard let web = PageTools.webView(tag: tag, url: url, appContext: self.appContext) else {
        promise.resolve(nil)
        return
      }
      web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .defaultClient) { result in
        switch result {
        case .success(let value): promise.resolve(value as? String)
        case .failure: promise.resolve(nil)
        }
      }
    }.runOnQueue(.main)

    Function("applyContentRules") {
      DispatchQueue.main.async { ContentBlocking.applyToAll() }
    }

    View(KeyCommandsView.self) {
      Events("onKeyCommand")

      Prop("commands") { (view: KeyCommandsView, commands: [[String: Any]]) in
        view.setCommands(commands)
      }
    }
  }
}

final class KeyCommandsView: ExpoView {
  let onKeyCommand = EventDispatcher()

  /// the action every command sends; added to the root view controller's class at runtime
  private static let actionSelector = NSSelectorFromString("bsvHandleKeyCommand:")
  /// the view currently receiving shortcuts (the most recently attached one)
  private static weak var active: KeyCommandsView?

  private var commands: [UIKeyCommand] = []
  /// "input|modifierFlags" → the JS id of the command
  private var idsByKey: [String: String] = [:]
  private weak var installedOn: UIViewController?
  private var installed: [UIKeyCommand] = []

  func setCommands(_ list: [[String: Any]]) {
    var built: [UIKeyCommand] = []
    var ids: [String: String] = [:]
    for item in list {
      guard let id = item["id"] as? String, let rawInput = item["input"] as? String else { continue }
      let input = KeyCommandsView.input(for: rawInput)
      var flags: UIKeyModifierFlags = []
      for modifier in (item["modifiers"] as? [String]) ?? ["command"] {
        switch modifier {
        case "command": flags.insert(.command)
        case "shift": flags.insert(.shift)
        case "option", "alt": flags.insert(.alternate)
        case "control": flags.insert(.control)
        default: break
        }
      }
      let command = UIKeyCommand(
        title: (item["title"] as? String) ?? "",
        action: KeyCommandsView.actionSelector,
        input: input,
        modifierFlags: flags
      )
      if #available(iOS 15.0, *) {
        // ⌘W and friends should reach the browser, not a focused page or text field
        command.wantsPriorityOverSystemBehavior = true
      }
      built.append(command)
      ids["\(input)|\(flags.rawValue)"] = id
    }
    commands = built
    idsByKey = ids
    reinstall()
  }

  private static func input(for name: String) -> String {
    switch name.lowercased() {
    case "escape": return UIKeyCommand.inputEscape
    case "enter", "return": return "\r"
    case "left": return UIKeyCommand.inputLeftArrow
    case "right": return UIKeyCommand.inputRightArrow
    case "up": return UIKeyCommand.inputUpArrow
    case "down": return UIKeyCommand.inputDownArrow
    case "tab": return "\t"
    default: return name.lowercased()
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      KeyCommandsView.active = self
      reinstall()
    } else {
      uninstall()
    }
  }

  private func reinstall() {
    uninstall()
    guard window != nil, let controller = window?.rootViewController else { return }
    KeyCommandsView.ensureHandler(on: controller)
    for command in commands {
      controller.addKeyCommand(command)
    }
    installed = commands
    installedOn = controller
  }

  private func uninstall() {
    if let controller = installedOn {
      for command in installed {
        controller.removeKeyCommand(command)
      }
    }
    installed = []
    installedOn = nil
  }

  /// Gives the root view controller's class an implementation of the shared
  /// action, forwarding to whichever KeyCommandsView is active.
  private static func ensureHandler(on controller: UIViewController) {
    guard let cls = object_getClass(controller) else { return }
    if class_getInstanceMethod(cls, actionSelector) != nil { return }
    let block: @convention(block) (AnyObject, UIKeyCommand) -> Void = { _, command in
      KeyCommandsView.active?.fire(command)
    }
    class_addMethod(cls, actionSelector, imp_implementationWithBlock(block), "v@:@")
  }

  private func fire(_ command: UIKeyCommand) {
    guard let input = command.input, let id = idsByKey["\(input)|\(command.modifierFlags.rawValue)"] else { return }
    onKeyCommand(["id": id])
  }
}


/// Holds the compiled rule list and attaches it to web views.
/// Finds the WKWebView behind a react-native-webview: by its React tag, or (where the tag can't
/// be resolved) the visible web view showing this address, or the largest visible one.
enum PageTools {
  static func webView(tag: Int, url: String, appContext: AppContext?) -> WKWebView? {
    if tag > 0, let host = appContext?.findView(withTag: tag, ofType: UIView.self), let web = first(in: host) {
      return web
    }
    var all: [WKWebView] = []
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows { collect(in: window, into: &all) }
    }
    let visible = all.filter { isVisible($0) }
    let normalized = url.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    if !normalized.isEmpty,
      let match = visible.first(where: {
        ($0.url?.absoluteString ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "/")) == normalized
      }) {
      return match
    }
    return visible.max(by: { area($0) < area($1) })
  }

  private static func first(in view: UIView) -> WKWebView? {
    if let web = view as? WKWebView { return web }
    for sub in view.subviews {
      if let web = first(in: sub) { return web }
    }
    return nil
  }

  private static func collect(in view: UIView, into list: inout [WKWebView]) {
    if let web = view as? WKWebView {
      list.append(web)
      return
    }
    for sub in view.subviews { collect(in: sub, into: &list) }
  }

  private static func isVisible(_ view: UIView) -> Bool {
    guard let window = view.window else { return false }
    var v: UIView? = view
    while let current = v {
      if current.isHidden || current.alpha < 0.05 { return false }
      v = current.superview
    }
    return view.convert(view.bounds, to: window).intersects(window.bounds)
  }

  private static func area(_ view: UIView) -> CGFloat {
    guard let window = view.window else { return 0 }
    let r = view.convert(view.bounds, to: window).intersection(window.bounds)
    return r.isNull ? 0 : r.width * r.height
  }
}

enum ContentBlocking {
  private static var rules: WKContentRuleList?
  /// web views that have the current list, so it's added once each
  private static let applied = NSHashTable<WKWebView>.weakObjects()

  static func setRules(_ list: WKContentRuleList?) {
    // take the old list off every web view that has it
    if let old = rules {
      for web in applied.allObjects { web.configuration.userContentController.remove(old) }
    }
    applied.removeAllObjects()
    rules = list
    applyToAll()
  }

  static func applyToAll() {
    guard let list = rules else { return }
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows { attach(list, in: window) }
    }
  }

  private static func attach(_ list: WKContentRuleList, in view: UIView) {
    if let web = view as? WKWebView {
      if !applied.contains(web) {
        web.configuration.userContentController.add(list)
        applied.add(web)
      }
      return
    }
    for sub in view.subviews { attach(list, in: sub) }
  }
}
