package expo.modules.browseractions

import android.app.role.RoleManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.HttpURLConnection
import java.net.URL

/**
 * The browser's page and app actions that need Android itself:
 *
 *  - pinShortcut: Add to Home screen. A launcher shortcut that opens the page in this app (a VIEW
 *    intent for its address, which hooks/useDeepLinking opens in a tab), with the site's icon.
 *  - printPage: Print / Save as PDF. The page on screen, as it is now (logged in, scrolled), through
 *    Android's print dialog, whose printers include Save as PDF.
 *  - isDefaultBrowser / requestDefaultBrowser: Android's browser role (10+), or the default apps
 *    screen before that.
 */
class BrowserActionsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BrowserActions")

    Function("canPinShortcut") {
      val context = appContext.reactContext ?: return@Function false
      ShortcutManagerCompat.isRequestPinShortcutSupported(context)
    }

    // iconUrls: tried in order (the page's own icons); the app's icon when none loads
    AsyncFunction("pinShortcut") { url: String, title: String, iconUrls: List<String>, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      Thread {
        try {
          val bitmap = iconUrls.firstNotNullOfOrNull { loadBitmap(it) }
          val icon = if (bitmap != null) IconCompat.createWithBitmap(square(bitmap))
          else IconCompat.createWithResource(context, context.applicationInfo.icon)
          val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName)
          val label = title.ifBlank { Uri.parse(url).host ?: url }
          val info = ShortcutInfoCompat.Builder(context, "page:" + url.hashCode())
            .setShortLabel(label.take(24))
            .setLongLabel(label.take(48))
            .setIcon(icon)
            .setIntent(intent)
            .build()
          promise.resolve(ShortcutManagerCompat.requestPinShortcut(context, info, null))
        } catch (e: Exception) {
          promise.resolve(false)
        }
      }.start()
    }

    // The web view showing `url` (the open tab), printed as it is; false when none is on screen
    Function("printPage") { url: String, title: String ->
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread {
        val root = activity.window?.decorView ?: return@runOnUiThread
        val webs = mutableListOf<WebView>()
        forEachWebView(root) { webs.add(it) }
        val web = webs.firstOrNull { it.url == url && it.isShown } ?: webs.firstOrNull { it.isShown } ?: return@runOnUiThread
        val name = title.ifBlank { Uri.parse(url).host ?: "Page" }
        val manager = activity.getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
        manager.print(name, web.createPrintDocumentAdapter(name), PrintAttributes.Builder().build())
      }
      true
    }

    Function("isDefaultBrowser") {
      val context = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val roles = context.getSystemService(RoleManager::class.java)
        roles != null && roles.isRoleAvailable(RoleManager.ROLE_BROWSER) && roles.isRoleHeld(RoleManager.ROLE_BROWSER)
      } else {
        val resolved = context.packageManager.resolveActivity(
          Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")), 0
        )
        resolved?.activityInfo?.packageName == context.packageName
      }
    }

    // Android's own "Set as default browser?" prompt; the default apps screen when there is none
    Function("requestDefaultBrowser") {
      val activity = appContext.currentActivity ?: return@Function false
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val roles = activity.getSystemService(RoleManager::class.java)
          if (roles != null && roles.isRoleAvailable(RoleManager.ROLE_BROWSER) && !roles.isRoleHeld(RoleManager.ROLE_BROWSER)) {
            activity.startActivityForResult(roles.createRequestRoleIntent(RoleManager.ROLE_BROWSER), 4711)
            return@Function true
          }
        }
        activity.startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  private fun loadBitmap(address: String): Bitmap? = try {
    val connection = URL(address).openConnection() as HttpURLConnection
    connection.connectTimeout = 4000
    connection.readTimeout = 4000
    connection.instanceFollowRedirects = true
    connection.inputStream.use { BitmapFactory.decodeStream(it) }?.takeIf { it.width >= 32 && it.height >= 32 }
  } catch (_: Exception) {
    null
  }

  // Launchers mask icons into their own shape: a square, centred, keeps the logo whole
  private fun square(bitmap: Bitmap): Bitmap {
    val side = maxOf(bitmap.width, bitmap.height)
    if (bitmap.width == bitmap.height) return bitmap
    val out = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(out)
    canvas.drawColor(android.graphics.Color.WHITE)
    canvas.drawBitmap(bitmap, ((side - bitmap.width) / 2).toFloat(), ((side - bitmap.height) / 2).toFloat(), null)
    return out
  }

  private fun forEachWebView(view: View, action: (WebView) -> Unit) {
    if (view is WebView) {
      action(view)
      return
    }
    if (view is ViewGroup) for (i in 0 until view.childCount) forEachWebView(view.getChildAt(i), action)
  }
}
