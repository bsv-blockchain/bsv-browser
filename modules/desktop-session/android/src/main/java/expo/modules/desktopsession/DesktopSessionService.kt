package expo.modules.desktopsession

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Keeps BSV Browser running in the background while a "Sign in on desktop" session is
 * connected, so the relay's WebSocket stays open and requests arrive. Shows the ongoing
 * "Signed in on desktop" notification with a Disconnect action; the session itself lives
 * in JavaScript (the toolbox's WalletConnectionProvider), which this only keeps alive.
 */
class DesktopSessionService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_DISCONNECT) {
      DesktopSessionModule.instance?.emitDisconnect()
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: ""
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: ""
    val disconnect = intent?.getStringExtra(EXTRA_DISCONNECT) ?: "Disconnect"
    val channelName = intent?.getStringExtra(EXTRA_CHANNEL) ?: title
    val notification = buildOngoing(this, title, text, disconnect, channelName)
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
      ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING else 0
    ServiceCompat.startForeground(this, ONGOING_ID, notification, type)
    // Not restarted by the system if it's killed: the session can't be resumed without the app.
    return START_NOT_STICKY
  }

  companion object {
    const val ACTION_DISCONNECT = "expo.modules.desktopsession.DISCONNECT"
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val EXTRA_DISCONNECT = "disconnect"
    const val EXTRA_CHANNEL = "channel"
    const val ONGOING_ID = 7301
    const val ONGOING_CHANNEL = "desktop_session"
    const val REQUEST_CHANNEL = "desktop_requests"

    fun ensureChannel(context: Context, id: String, name: String, importance: Int) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(NotificationManager::class.java) ?: return
      val existing = manager.getNotificationChannel(id)
      if (existing == null || existing.name != name) {
        manager.createNotificationChannel(NotificationChannel(id, name, importance).apply { setShowBadge(false) })
      }
    }

    /** Opens the app where it was (singleTop), so the permission sheet already on screen shows. */
    fun openAppIntent(context: Context): PendingIntent? {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun smallIcon(context: Context): Int {
      val res = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      return if (res != 0) res else context.applicationInfo.icon
    }

    fun buildOngoing(context: Context, title: String, text: String, disconnect: String, channelName: String): Notification {
      ensureChannel(context, ONGOING_CHANNEL, channelName, NotificationManager.IMPORTANCE_LOW)
      val stop = Intent(context, DesktopSessionService::class.java).setAction(ACTION_DISCONNECT)
      val stopPending = PendingIntent.getService(context, 1, stop, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      return NotificationCompat.Builder(context, ONGOING_CHANNEL)
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(text)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setContentIntent(openAppIntent(context))
        .addAction(0, disconnect, stopPending)
        .build()
    }
  }
}
