package expo.modules.securesurface

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Keeps secrets off shared surfaces.
 *
 * - setSecureWindow: FLAG_SECURE on the current activity (no screenshots, no
 *   screen recording, blank in Recents) while a secret is on screen.
 * - setRecentsHidden: Android 13+ only; hides the Recents thumbnail without
 *   blocking screenshots.
 * - setSensitiveString: copies text marked sensitive (the system clipboard
 *   preview hides it) and clears it after expireSeconds if it is still ours.
 */
class SecureSurfaceModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var pendingClear: Runnable? = null
  private var clipListener: ClipboardManager.OnPrimaryClipChangedListener? = null
  /** set when the clipboard changed after our copy (seen only while we're in front) */
  private var clipReplaced = false

  private val clipboard: ClipboardManager?
    get() = appContext.reactContext?.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager

  override fun definition() = ModuleDefinition {
    Name("SecureSurface")

    AsyncFunction("setSecureWindow") { enabled: Boolean ->
      val activity = appContext.currentActivity ?: return@AsyncFunction
      if (enabled) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setRecentsHidden") { hidden: Boolean ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        appContext.currentActivity?.setRecentsScreenshotEnabled(!hidden)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setSensitiveString") { text: String, expireSeconds: Double ->
      val cm = clipboard ?: return@AsyncFunction false
      val clip = ClipData.newPlainText("", text)
      val extras = PersistableBundle()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
      }
      // The key before Android 13 made it a constant; some OEM keyboards read it.
      extras.putBoolean("android.content.extra.IS_SENSITIVE", true)
      clip.description.extras = extras

      cm.setPrimaryClip(clip)
      watchForReplacement(cm, text)
      scheduleClear(text, expireSeconds)
      true
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      pendingClear?.let { handler.removeCallbacks(it) }
      pendingClear = null
      clipListener?.let { listener -> clipboard?.removePrimaryClipChangedListener(listener) }
      clipListener = null
    }
  }

  private fun watchForReplacement(cm: ClipboardManager, text: String) {
    clipListener?.let { cm.removePrimaryClipChangedListener(it) }
    clipReplaced = false
    val listener = ClipboardManager.OnPrimaryClipChangedListener {
      // The callback can also arrive for our own copy, so compare when we can read.
      val current: String? = try {
        cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
      } catch (_: Exception) {
        null
      }
      if (current == null || current != text) clipReplaced = true
    }
    clipListener = listener
    cm.addPrimaryClipChangedListener(listener)
  }

  private fun scheduleClear(text: String, expireSeconds: Double) {
    pendingClear?.let { handler.removeCallbacks(it) }
    val delayMs = (expireSeconds.coerceAtLeast(1.0) * 1000).toLong()
    val task = Runnable {
      pendingClear = null
      val cm = clipboard ?: return@Runnable
      clipListener?.let { cm.removePrimaryClipChangedListener(it) }
      clipListener = null
      // Android 10+ only lets the app in front read the clipboard. If we can
      // read it, compare; if we can't, clear only if nothing replaced our copy
      // while we were watching.
      val current: String? = try {
        cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
      } catch (_: Exception) {
        null
      }
      val stillOurs = if (current != null) current == text else !clipReplaced
      if (!stillOurs) return@Runnable
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          cm.clearPrimaryClip()
        } else {
          cm.setPrimaryClip(ClipData.newPlainText("", ""))
        }
      } catch (_: Exception) {
        // nothing more we can do
      }
    }
    pendingClear = task
    handler.postDelayed(task, delayMs)
  }
}
