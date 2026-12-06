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
