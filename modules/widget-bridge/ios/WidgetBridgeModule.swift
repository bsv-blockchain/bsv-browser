import ExpoModulesCore
import WidgetKit

/// The home-screen widget's data: one JSON snapshot in the App Group the widget
/// extension (ios/BSVBrowserWidget) shares with the app, then a reload of its
/// timelines. The snapshot holds the balance as text, the profile's name and colour,
/// and the widget's words; never a key (see utils/widgetSnapshot.ts).
public class WidgetBridgeModule: Module {
  /// Must match the widget extension and both targets' entitlements.
  static let appGroup = "group.org.bsvassociation.browser"
  static let snapshotKey = "widgetSnapshot"

  public func definition() -> ModuleDefinition {
    Name("WidgetBridge")

    AsyncFunction("setSnapshot") { (json: String) -> Bool in
      guard let defaults = UserDefaults(suiteName: Self.appGroup) else { return false }
      if defaults.string(forKey: Self.snapshotKey) == json { return true }
      defaults.set(json, forKey: Self.snapshotKey)
      WidgetCenter.shared.reloadAllTimelines()
      return true
    }

    AsyncFunction("clearSnapshot") { () in
      UserDefaults(suiteName: Self.appGroup)?.removeObject(forKey: Self.snapshotKey)
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
