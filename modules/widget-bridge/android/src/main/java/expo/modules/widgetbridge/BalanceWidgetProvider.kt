package expo.modules.widgetbridge

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews

/**
 * The home-screen widget, the phone's version of desktop's tray (PR #158).
 *
 * 2×2: the profile, then the balance (or "••••••" with Hide balance on, or "Wallet locked"
 * with app lock on and the app not open). Wider: Pay, Get paid and Scan beside it. Every tap
 * opens a bsv-browser://quick/… link that the app runs after unlocking (hooks/useQuickActions).
 * Monochrome, light and dark from the app's tokens (res/values[-night]/bsv_widget_colors.xml).
 */
class BalanceWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { update(context, manager, it) }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, newOptions: Bundle) {
    update(context, manager, id)
  }

  companion object {
    private const val HIDDEN_AMOUNT = "••••••"
    /** Narrower than this (dp), the widget has no room for the buttons. */
    private const val MEDIUM_MIN_WIDTH = 250

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, BalanceWidgetProvider::class.java))
      ids.forEach { update(context, manager, it) }
    }

    fun update(context: Context, manager: AppWidgetManager, id: Int) {
      val snapshot = WidgetSnapshotStore.load(context)
      val views = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        RemoteViews(
          mapOf(
            SizeF(100f, 80f) to build(context, snapshot, R.layout.bsv_widget_small, false),
            SizeF(MEDIUM_MIN_WIDTH.toFloat(), 80f) to build(context, snapshot, R.layout.bsv_widget_medium, true)
          )
        )
      } else {
        val width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
        if (width >= MEDIUM_MIN_WIDTH) build(context, snapshot, R.layout.bsv_widget_medium, true)
        else build(context, snapshot, R.layout.bsv_widget_small, false)
      }
      manager.updateAppWidget(id, views)
    }

    private fun build(context: Context, s: WidgetSnapshotStore.Snapshot?, layout: Int, medium: Boolean): RemoteViews {
      val v = RemoteViews(context.packageName, layout)
      val res = context.resources
      val labels = s?.labels

      // Profile row: coloured dot + name (and the network off mainnet).
      if (s == null || s.profileName.isEmpty()) {
        v.setViewVisibility(R.id.bsv_widget_profile_row, View.GONE)
      } else {
        v.setViewVisibility(R.id.bsv_widget_profile_row, View.VISIBLE)
        v.setTextViewText(R.id.bsv_widget_profile, listOfNotNull(s.profileName, s.networkLabel).joinToString(" · "))
        val color = try { s.profileColor?.let { Color.parseColor(it) } } catch (_: Exception) { null }
        if (color != null) v.setInt(R.id.bsv_widget_dot, "setColorFilter", color)
      }

      var label: String? = null
      val balance: String
      var secondary: String? = null
      var big = true
      when (s?.state) {
        "balance" -> {
          label = labels?.balance
          balance = s.balanceText ?: HIDDEN_AMOUNT
          secondary = s.secondaryText
        }
        "hidden" -> {
          label = labels?.balance
          balance = HIDDEN_AMOUNT
          secondary = labels?.hidden
        }
        "locked" -> {
          balance = labels?.locked ?: "BSV Browser"
          secondary = labels?.lockedHint
          big = false
        }
        else -> {
          balance = "BSV Browser"
          secondary = labels?.empty ?: res.getString(R.string.bsv_widget_open)
          big = false
        }
      }
      v.setTextViewText(R.id.bsv_widget_balance, balance)
      v.setTextViewTextSize(R.id.bsv_widget_balance, TypedValue.COMPLEX_UNIT_SP, if (big) 24f else 18f)
      setOptional(v, R.id.bsv_widget_label, label)
      setOptional(v, R.id.bsv_widget_secondary, secondary)
      v.setContentDescription(R.id.bsv_widget_root, listOfNotNull(s?.profileName, label, balance, secondary).joinToString(", "))

      v.setOnClickPendingIntent(R.id.bsv_widget_root, link(context, "wallet", 0))
      if (medium) {
        labels?.pay?.let { v.setTextViewText(R.id.bsv_widget_pay, it) }
        labels?.getPaid?.let { v.setTextViewText(R.id.bsv_widget_get_paid, it) }
        labels?.scan?.let { v.setTextViewText(R.id.bsv_widget_scan, it) }
        v.setOnClickPendingIntent(R.id.bsv_widget_pay, link(context, "pay", 1))
        v.setOnClickPendingIntent(R.id.bsv_widget_get_paid, link(context, "get-paid", 2))
        v.setOnClickPendingIntent(R.id.bsv_widget_scan, link(context, "scan", 3))
      }
      return v
    }

    private fun setOptional(v: RemoteViews, id: Int, text: String?) {
      if (text.isNullOrEmpty()) {
        v.setViewVisibility(id, View.GONE)
      } else {
        v.setViewVisibility(id, View.VISIBLE)
        v.setTextViewText(id, text)
      }
    }

    /** bsv-browser://quick/<action> into this app (utils/quickActions.ts reads it). */
    private fun link(context: Context, action: String, requestCode: Int): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse("bsv-browser://quick/$action")).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      return PendingIntent.getActivity(
        context,
        requestCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
  }
}
