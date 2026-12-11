package expo.modules.desktopsession

import android.app.NotificationManager
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * "Sign in on desktop" on Android: start, update and stop the foreground service that keeps the
 * relay connection alive (DesktopSessionService), and post a notification when a request from
 * the desktop site needs approval while the app is in the background. Nothing here talks to the
 * relay or sees a request's contents; the app passes the text to show.
 */
class DesktopSessionModule : Module() {
  companion object {
    @Volatile var instance: DesktopSessionModule? = null
    private const val REQUEST_ID = 7302
  }

  fun emitDisconnect() {
    sendEvent("onDisconnect", mapOf<String, Any>())
  }

  override fun definition() = ModuleDefinition {
    Name("DesktopSession")
    Events("onDisconnect")

    OnCreate { instance = this@DesktopSessionModule }
    OnDestroy { if (instance === this@DesktopSessionModule) instance = null }

    /** Start (or refresh) the service and its ongoing notification. Call while the app is in front. */
    Function("start") { title: String, text: String, disconnect: String, channelName: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, DesktopSessionService::class.java)
        .putExtra(DesktopSessionService.EXTRA_TITLE, title)
        .putExtra(DesktopSessionService.EXTRA_TEXT, text)
        .putExtra(DesktopSessionService.EXTRA_DISCONNECT, disconnect)
        .putExtra(DesktopSessionService.EXTRA_CHANNEL, channelName)
      try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (e: Exception) {
        // Android 12+ refuses to start one from the background; the next start in front works
        false
      }
    }

    /** Change the ongoing notification's text without restarting the service (safe in the background). */
    Function("update") { title: String, text: String, disconnect: String, channelName: String ->
      val context = appContext.reactContext ?: return@Function false
      val notification = DesktopSessionService.buildOngoing(context, title, text, disconnect, channelName)
      try {
        NotificationManagerCompat.from(context).notify(DesktopSessionService.ONGOING_ID, notification)
        true
      } catch (e: SecurityException) {
        false
      }
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function false
      context.stopService(Intent(context, DesktopSessionService::class.java))
      NotificationManagerCompat.from(context).cancel(REQUEST_ID)
      true
    }

    /** A request needs approval: one notification, replaced by the next, opening the app. */
    Function("notifyRequest") { title: String, body: String, channelName: String ->
      val context = appContext.reactContext ?: return@Function false
      DesktopSessionService.ensureChannel(context, DesktopSessionService.REQUEST_CHANNEL, channelName, NotificationManager.IMPORTANCE_HIGH)
      val notification = NotificationCompat.Builder(context, DesktopSessionService.REQUEST_CHANNEL)
        .setSmallIcon(DesktopSessionService.smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setAutoCancel(true)
        .setTimeoutAfter(30_000)
        .setContentIntent(DesktopSessionService.openAppIntent(context))
        .build()
      try {
        NotificationManagerCompat.from(context).notify(REQUEST_ID, notification)
        true
      } catch (e: SecurityException) {
        false
      }
    }

    Function("clearRequest") {
      val context = appContext.reactContext ?: return@Function false
      NotificationManagerCompat.from(context).cancel(REQUEST_ID)
      true
    }
  }
}
