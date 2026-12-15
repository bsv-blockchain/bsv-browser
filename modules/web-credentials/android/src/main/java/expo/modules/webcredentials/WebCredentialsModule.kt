package expo.modules.webcredentials

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Passwords and passkeys in web pages, through the user's password manager (Google Password
 * Manager, 1Password, Bitwarden, LastPass, Samsung Pass…).
 *
 *  - Passkeys: each web view gets WebAuthn support in browser mode, so a page's
 *    navigator.credentials requests for its own site go to Android's Credential Manager and the
 *    chosen provider (AndroidX WebKit 1.12+, and a WebView that supports it). The providers also
 *    check that the calling app is on their list of trusted browsers.
 *  - Passwords: Android's autofill framework already reaches into web views; this keeps every
 *    web view marked as important for autofill so login forms are offered and saved.
 *
 * react-native-webview has no setting for either, so they are applied to every web view in the
 * activity as pages start loading (applyToAll), the way iOS attaches its blocking rules.
 */
class WebCredentialsModule : Module() {
  private val configured = java.util.Collections.newSetFromMap(java.util.WeakHashMap<WebView, Boolean>())

  override fun definition() = ModuleDefinition {
    Name("WebCredentials")

    Function("isPasskeySupported") {
      WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)
    }

    // Settings → Passwords and passkeys: the system screen for choosing the password manager.
    // Android 14+: "Passwords & passkeys" (the action needs a package: data URI to resolve).
    // Earlier: the autofill service picker, opened for the current service. Else Settings.
    Function("openProviderSettings") {
      val activity = appContext.currentActivity ?: return@Function false
      val intents = mutableListOf<android.content.Intent>()
      if (android.os.Build.VERSION.SDK_INT >= 34) {
        intents.add(
          android.content.Intent("android.settings.CREDENTIAL_PROVIDER")
            .setData(android.net.Uri.parse("package:${activity.packageName}"))
        )
      }
      val current = try {
        android.provider.Settings.Secure.getString(activity.contentResolver, "autofill_service")
      } catch (_: Exception) {
        null
      }
      val currentPackage = current?.substringBefore('/')?.takeIf { it.isNotBlank() }
      if (currentPackage != null) {
        intents.add(
          android.content.Intent(android.provider.Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE)
            .setData(android.net.Uri.parse("package:$currentPackage"))
        )
      }
      intents.add(android.content.Intent(android.provider.Settings.ACTION_SETTINGS))
      for (intent in intents) {
        try {
          activity.startActivity(intent)
          return@Function true
        } catch (_: Exception) {}
      }
      false
    }

    // passkeyMode: 0 = off, 1 = the app's own linked sites, 2 = every site (browser)
    Function("applyToAll") { passkeyMode: Int ->
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread {
        val root = activity.window?.decorView ?: return@runOnUiThread
        forEachWebView(root) { web -> if (configured.add(web)) configure(web, passkeyMode) }
      }
      true
    }
  }

  private fun configure(web: WebView, passkeyMode: Int) {
    web.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_YES
    if (passkeyMode > 0 && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
      val mode =
        if (passkeyMode >= 2) WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_BROWSER
        else WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP
      try {
        WebSettingsCompat.setWebAuthenticationSupport(web.settings, mode)
      } catch (_: Exception) {}
    }
  }

  private fun forEachWebView(view: View, block: (WebView) -> Unit) {
    if (view is WebView) {
      block(view)
      return
    }
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) forEachWebView(view.getChildAt(i), block)
    }
  }
}
