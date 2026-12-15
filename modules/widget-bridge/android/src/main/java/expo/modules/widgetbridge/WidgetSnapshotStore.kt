package expo.modules.widgetbridge

import android.content.Context
import org.json.JSONObject

/** Where the snapshot lives: the app's own SharedPreferences (MODE_PRIVATE), read by the widget in-process. */
object WidgetSnapshotStore {
  private const val PREFS = "bsv_widget"
  private const val KEY = "widgetSnapshot"

  fun read(context: Context): String? =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)

  fun write(context: Context, json: String?) {
    val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    if (json == null) editor.remove(KEY) else editor.putString(KEY, json)
    editor.apply()
  }

  /** The parsed snapshot, or null when there is none or it is damaged. */
  fun load(context: Context): Snapshot? {
    val raw = read(context) ?: return null
    return try {
      val o = JSONObject(raw)
      val labels = o.optJSONObject("labels") ?: JSONObject()
      Snapshot(
        state = o.optString("state", "empty"),
        balanceText = o.optNullable("balanceText"),
        secondaryText = o.optNullable("secondaryText"),
        profileName = o.optString("profileName", ""),
        profileColor = o.optNullable("profileColor"),
        networkLabel = o.optNullable("networkLabel"),
        labels = Labels(
          balance = labels.optNullable("balance"),
          pay = labels.optNullable("pay"),
          getPaid = labels.optNullable("getPaid"),
          scan = labels.optNullable("scan"),
          locked = labels.optNullable("locked"),
          lockedHint = labels.optNullable("lockedHint"),
          hidden = labels.optNullable("hidden"),
          empty = labels.optNullable("empty")
        )
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun JSONObject.optNullable(key: String): String? =
    if (isNull(key) || !has(key)) null else optString(key).takeIf { it.isNotEmpty() }

  data class Labels(
    val balance: String?,
    val pay: String?,
    val getPaid: String?,
    val scan: String?,
    val locked: String?,
    val lockedHint: String?,
    val hidden: String?,
    val empty: String?
  )

  data class Snapshot(
    val state: String,
    val balanceText: String?,
    val secondaryText: String?,
    val profileName: String,
    val profileColor: String?,
    val networkLabel: String?,
    val labels: Labels
  )
}
