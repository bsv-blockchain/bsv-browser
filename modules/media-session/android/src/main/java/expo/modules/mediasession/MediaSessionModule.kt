package expo.modules.mediasession

import android.app.PictureInPictureParams
import android.content.Intent
import android.os.Build
import android.util.Rational
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Playing in the background, as Brave and Chrome do on Android:
 *
 *  - setPlaying(true, …) while a page plays audio or video starts MediaPlaybackService, a
 *    foreground service with a "Playing in BSV Browser" notification (and Pause). Without it
 *    Android freezes the app soon after it leaves the screen and the sound stops.
 *  - setAutoPip(true, w, h) while a fullscreen video plays lets Android 12+ shrink the app to a
 *    picture-in-picture window when you go home.
 *
 * The notification's Pause comes back to JS as onMediaAction { action: "pause" }.
 */
class MediaSessionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MediaSession")
    Events("onMediaAction")

    OnCreate {
      MediaPlaybackService.onAction = { action -> sendEvent("onMediaAction", mapOf("action" to action)) }
    }

    OnDestroy {
      MediaPlaybackService.onAction = null
      val context = appContext.reactContext?.applicationContext
      if (context != null) context.stopService(Intent(context, MediaPlaybackService::class.java))
    }

    Function("setPlaying") { playing: Boolean, title: String, text: String, pauseLabel: String ->
      val context = appContext.reactContext?.applicationContext ?: return@Function false
      val intent = Intent(context, MediaPlaybackService::class.java)
      if (!playing) {
        context.stopService(intent)
        return@Function true
      }
      intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title)
      intent.putExtra(MediaPlaybackService.EXTRA_TEXT, text)
      intent.putExtra(MediaPlaybackService.EXTRA_PAUSE, pauseLabel)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
        else context.startService(intent)
        true
      } catch (e: Exception) {
        // Android 12+ refuses to start one from the background; the next play in the app will
        false
      }
    }

    Function("setAutoPip") { enabled: Boolean, width: Int, height: Int ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function false
      val activity = appContext.currentActivity ?: return@Function false
      // Android accepts aspect ratios between 1:2.39 and 2.39:1
      val w = if (width > 0) width else 16
      val h = if (height > 0) height else 9
      val ratio = (w.toDouble() / h).coerceIn(1 / 2.38, 2.38)
      val params = PictureInPictureParams.Builder()
        .setAspectRatio(Rational((ratio * 1000).toInt(), 1000))
        .setAutoEnterEnabled(enabled)
        .setSeamlessResizeEnabled(true)
        .build()
      activity.runOnUiThread {
        try {
          activity.setPictureInPictureParams(params)
        } catch (_: Exception) {}
      }
      true
    }
  }
}
