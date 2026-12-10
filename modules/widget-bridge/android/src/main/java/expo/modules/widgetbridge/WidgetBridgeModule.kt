package expo.modules.widgetbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The home-screen widget's data: one JSON snapshot (utils/widgetSnapshot.ts: the balance as
 * text, the profile's name and colour, the widget's words; never a key) in this app's private
 * SharedPreferences, then a redraw of every placed widget (BalanceWidgetProvider).
 */
class WidgetBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WidgetBridge")

    AsyncFunction("setSnapshot") { json: String ->
      val context = appContext.reactContext?.applicationContext ?: return@AsyncFunction false
      if (WidgetSnapshotStore.read(context) == json) return@AsyncFunction true
      WidgetSnapshotStore.write(context, json)
      BalanceWidgetProvider.updateAll(context)
      true
    }

    AsyncFunction("clearSnapshot") {
      val context = appContext.reactContext?.applicationContext
      if (context != null) {
        WidgetSnapshotStore.write(context, null)
        BalanceWidgetProvider.updateAll(context)
      }
    }
  }
}
