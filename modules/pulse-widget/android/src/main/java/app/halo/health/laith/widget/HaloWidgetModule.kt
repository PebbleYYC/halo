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
      val ctx: Context = appContext.reactContext ?: return@Function false
      val prefs = ctx.getSharedPreferences(HaloWidgetRenderer.PREFS_NAME, Context.MODE_PRIVATE)
      val editor = prefs.edit().clear()

      val hasData = (payload["hasData"] as? Boolean) ?: false
      val day = (payload["day"] as? String) ?: "--"

      editor.putBoolean("hasData", hasData)
      editor.putString("day", day)

      (payload["energyPct"] as? Number)?.let { editor.putInt("energyPct", it.toInt()) }
      (payload["recoveryPct"] as? Number)?.let { editor.putInt("recoveryPct", it.toInt()) }
      (payload["strain"] as? Number)?.let { editor.putFloat("strain", it.toFloat()) }
      (payload["sleepPct"] as? Number)?.let { editor.putInt("sleepPct", it.toInt()) }
      (payload["hrvMs"] as? Number)?.let { editor.putInt("hrvMs", it.toInt()) }
      (payload["rhrBpm"] as? Number)?.let { editor.putInt("rhrBpm", it.toInt()) }

      editor.apply()

      HaloWidgetRenderer.updateAll(ctx)

      val mgr = AppWidgetManager.getInstance(ctx)
      val providers = listOf(
        HaloReadyWidgetProvider::class.java to HaloWidgetRenderer.ACTION_UPDATE_READY,
        HaloPillWidgetProvider::class.java to HaloWidgetRenderer.ACTION_UPDATE_PILL,
        HaloCoachWidgetProvider::class.java to HaloWidgetRenderer.ACTION_UPDATE_COACH
      )
      for ((providerClass, actionName) in providers) {
        val ids = mgr.getAppWidgetIds(ComponentName(ctx, providerClass))
        if (ids.isNotEmpty()) {
          val intent = Intent(ctx, providerClass).apply {
            action = actionName
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
          }
          ctx.sendBroadcast(intent)
        }
      }

      true
    }
  }
}
