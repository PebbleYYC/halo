package app.halo.health.laith.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class HaloWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PulseWidget")

    Function("applySnapshot") { payload: Map<String, Any?> ->
      val ctx: Context = appContext.reactContext ?: appContext.currentActivity?.applicationContext ?: return@Function false
      val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val editor = prefs.edit()

      val hasData = (payload["hasData"] as? Boolean) ?: false
      val day = (payload["day"] as? String) ?: "--"
      editor.putBoolean("hasData", hasData)
      editor.putString("day", day)

      putNullableInt(editor, payload, "energyPct")
      putNullableInt(editor, payload, "recoveryPct")
      putNullableFloat(editor, payload, "strain")
      putNullableInt(editor, payload, "sleepPct")
      putNullableInt(editor, payload, "hrvMs")
      putNullableInt(editor, payload, "rhrBpm")

      editor.putLong("updatedAtMs", System.currentTimeMillis())
      editor.apply()

      requestWidgetRefresh(ctx)
      true
    }

    Function("clearSnapshot") {
      val ctx: Context = appContext.reactContext ?: appContext.currentActivity?.applicationContext ?: return@Function false
      ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
      requestWidgetRefresh(ctx)
      true
    }
  }

  private fun putNullableInt(
    editor: android.content.SharedPreferences.Editor,
    payload: Map<String, Any?>,
    key: String
  ) {
    val raw = payload[key]
    if (raw is Number) {
      editor.putInt(key, raw.toInt())
    } else {
      editor.remove(key)
    }
  }

  private fun putNullableFloat(
    editor: android.content.SharedPreferences.Editor,
    payload: Map<String, Any?>,
    key: String
  ) {
    val raw = payload[key]
    if (raw is Number) {
      editor.putFloat(key, raw.toFloat())
    } else {
      editor.remove(key)
    }
  }

  private fun requestWidgetRefresh(ctx: Context) {
    val appWidgetManager = AppWidgetManager.getInstance(ctx) ?: return
    val providerNames = listOf(
      "$WIDGET_PKG.HaloReadyWidgetProvider",
      "$WIDGET_PKG.HaloPillWidgetProvider",
      "$WIDGET_PKG.HaloCoachWidgetProvider"
    )

    try {
      val rendererCls = Class.forName("$WIDGET_PKG.HaloWidgetRenderer")
      val updateAllMethod = rendererCls.getMethod("updateAll", Context::class.java)
      updateAllMethod.invoke(null, ctx)
    } catch (_: Throwable) {
      // Fallback to broadcast if renderer isn't loaded yet
    }

    for (className in providerNames) {
      try {
        val cls = Class.forName(className)
        val component = ComponentName(ctx, cls)
        val ids = appWidgetManager.getAppWidgetIds(component)
        if (ids != null && ids.isNotEmpty()) {
          val updateIntent = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).apply {
            this.component = component
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
          }
          ctx.sendBroadcast(updateIntent)
        }
      } catch (_: Throwable) {
        // Ignore missing receiver or broadcast restrictions
      }
    }
  }

  companion object {
    private const val PREFS_NAME = "halo_widget_prefs"
    private const val WIDGET_PKG = "app.halo.health.laith.widget"
  }
}
