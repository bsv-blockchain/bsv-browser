import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

/// Keeps secrets off shared surfaces.
///
/// - `setSensitiveString`: writes to the general pasteboard as a local-only
///   item (never synced to other devices through Universal Clipboard) that the
///   system removes once it expires.
/// - `setSecureWindow` / `setRecentsHidden`: Android-only, no-ops here. On iOS
///   the app-switcher snapshot is covered from JS (AppLockGate).
public class SecureSurfaceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SecureSurface")

    AsyncFunction("setSecureWindow") { (_: Bool) in
      // Android FLAG_SECURE only.
    }

    AsyncFunction("setRecentsHidden") { (_: Bool) in
      // Android setRecentsScreenshotEnabled only.
    }

    AsyncFunction("setSensitiveString") { (text: String, expireSeconds: Double) -> Bool in
      let seconds = max(1, expireSeconds)
      UIPasteboard.general.setItems(
        [[UTType.utf8PlainText.identifier: text]],
        options: [
          .localOnly: true,
          .expirationDate: Date().addingTimeInterval(seconds)
        ]
      )
      return true
    }.runOnQueue(.main)
  }
}
