const { withAndroidManifest, withDangerousMod, withStringsXml } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeIfChanged(filePath, content) {
  ensureDir(path.dirname(filePath));
  if (!fs.existsSync(filePath) || fs.readFileSync(filePath, "utf8") !== content) {
    fs.writeFileSync(filePath, content, "utf8");
  }
}

function withHaloWidget(config) {
  const pkg = config.android?.package || "app.halo.health.laith";
  const pkgPath = pkg.replace(/\./g, "/");

  config = withStringsXml(config, (mod) => {
    const items = mod.modResults.resources.string || [];
    const entries = [
      ["halo_widget_ready_label", "Halo Energy & Ready"],
      ["halo_widget_pill_label", "Halo Energy Pill"],
      ["halo_widget_coach_label", "Halo Coach"],
    ];
    for (const [name, value] of entries) {
      const idx = items.findIndex((s) => s.$?.name === name);
      if (idx >= 0) {
        items[idx]._ = value;
      } else {
        items.push({ $: { name, translatable: "false" }, _: value });
      }
    }
    mod.modResults.resources.string = items;
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) return mod;
    app.receiver = app.receiver || [];

    const receivers = [
      {
        name: `${pkg}.widget.HaloReadyWidgetProvider`,
        resource: "@xml/halo_widget_ready_info",
        action: "app.halo.health.laith.ACTION_WIDGET_UPDATE_READY",
      },
      {
        name: `${pkg}.widget.HaloPillWidgetProvider`,
        resource: "@xml/halo_widget_pill_info",
        action: "app.halo.health.laith.ACTION_WIDGET_UPDATE_PILL",
      },
      {
        name: `${pkg}.widget.HaloCoachWidgetProvider`,
        resource: "@xml/halo_widget_coach_info",
        action: "app.halo.health.laith.ACTION_WIDGET_UPDATE_COACH",
      },
    ];

    for (const r of receivers) {
      const existing = app.receiver.find((item) => item.$?.["android:name"] === r.name);
      const receiverDef = {
        $: {
          "android:name": r.name,
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [
              { $: { "android:name": "android.appwidget.action.APPWIDGET_UPDATE" } },
              { $: { "android:name": r.action } },
            ],
          },
        ],
        "meta-data": [
          {
            $: {
              "android:name": "android.appwidget.provider",
              "android:resource": r.resource,
            },
          },
        ],
      };
      if (existing) {
        Object.assign(existing, receiverDef);
      } else {
        app.receiver.push(receiverDef);
      }
    }

    return mod;
  });

  config = withDangerousMod(config, [
    "android",
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const resRoot = path.join(projectRoot, "android/app/src/main/res");
      const kotlinDir = path.join(projectRoot, `android/app/src/main/java/${pkgPath}/widget`);

      writeIfChanged(
        path.join(resRoot, "drawable/halo_widget_bg.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#040609" />
  <stroke android:width="1dp" android:color="#18222F" />
  <corners android:radius="20dp" />
</shape>
`
      );

      writeIfChanged(
        path.join(resRoot, "drawable/halo_widget_coach_btn.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#0E1A26" />
  <stroke android:width="1dp" android:color="#2F7F84" />
  <corners android:radius="12dp" />
</shape>
`
      );

      writeIfChanged(
        path.join(resRoot, "xml/halo_widget_ready_info.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="250dp"
  android:minHeight="110dp"
  android:targetCellWidth="4"
  android:targetCellHeight="2"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/halo_widget_ready"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`
      );

      writeIfChanged(
        path.join(resRoot, "xml/halo_widget_pill_info.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="110dp"
  android:minHeight="110dp"
  android:targetCellWidth="2"
  android:targetCellHeight="2"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/halo_widget_pill"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`
      );

      writeIfChanged(
        path.join(resRoot, "xml/halo_widget_coach_info.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="140dp"
  android:minHeight="48dp"
  android:targetCellWidth="2"
  android:targetCellHeight="1"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/halo_widget_coach"
  android:resizeMode="horizontal"
  android:widgetCategory="home_screen" />
`
      );

      writeIfChanged(
        path.join(resRoot, "layout/halo_widget_ready.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/halo_ready_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="@drawable/halo_widget_bg"
  android:orientation="vertical"
  android:padding="14dp">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:gravity="center_vertical"
    android:orientation="horizontal">

    <TextView
      android:id="@+id/halo_ready_title"
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="ENERGY BANK"
      android:textColor="#8A99AD"
      android:textSize="11sp"
      android:textStyle="bold" />

    <TextView
      android:id="@+id/halo_ready_day"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:text="--"
      android:textColor="#67768B"
      android:textSize="11sp" />
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="0dp"
    android:layout_weight="1"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:paddingTop="4dp">

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1.25"
      android:orientation="vertical">

      <TextView
        android:id="@+id/halo_energy_val"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="--%"
        android:textColor="#F4F7FB"
        android:textSize="28sp"
        android:textStyle="bold" />

      <TextView
        android:id="@+id/halo_energy_sub"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Sync to load"
        android:textColor="#8A99AD"
        android:textSize="11sp" />
    </LinearLayout>

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:orientation="vertical">

      <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="RECOVERY"
        android:textColor="#67768B"
        android:textSize="10sp" />

      <TextView
        android:id="@+id/halo_recovery_val"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="--%"
        android:textColor="#38D399"
        android:textSize="16sp"
        android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:orientation="vertical">

      <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="STRAIN"
        android:textColor="#67768B"
        android:textSize="10sp" />

      <TextView
        android:id="@+id/halo_strain_val"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="--"
        android:textColor="#60A5FA"
        android:textSize="16sp"
        android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:orientation="vertical">

      <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="SLEEP"
        android:textColor="#67768B"
        android:textSize="10sp" />

      <TextView
        android:id="@+id/halo_sleep_val"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="--%"
        android:textColor="#C084FC"
        android:textSize="16sp"
        android:textStyle="bold" />
    </LinearLayout>
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:paddingTop="4dp">

    <TextView
      android:id="@+id/halo_vitals_val"
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:text="HRV -- ms  ·  RHR -- bpm"
      android:textColor="#7D8CA1"
      android:textSize="11sp" />

    <TextView
      android:id="@+id/halo_ready_coach_btn"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:background="@drawable/halo_widget_coach_btn"
      android:paddingHorizontal="10dp"
      android:paddingVertical="5dp"
      android:text="Ask Coach"
      android:textColor="#9AE6EC"
      android:textSize="11sp"
      android:textStyle="bold" />
  </LinearLayout>
</LinearLayout>
`
      );

      writeIfChanged(
        path.join(resRoot, "layout/halo_widget_pill.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/halo_pill_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="@drawable/halo_widget_bg"
  android:gravity="center_vertical"
  android:orientation="vertical"
  android:padding="14dp">

  <TextView
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:text="ENERGY"
    android:textColor="#8A99AD"
    android:textSize="10sp"
    android:textStyle="bold" />

  <TextView
    android:id="@+id/halo_pill_energy"
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:paddingTop="2dp"
    android:text="--%"
    android:textColor="#F4F7FB"
    android:textSize="28sp"
    android:textStyle="bold" />

  <TextView
    android:id="@+id/halo_pill_ready"
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:paddingTop="4dp"
    android:text="Ready --%"
    android:textColor="#38D399"
    android:textSize="12sp"
    android:textStyle="bold" />

  <TextView
    android:id="@+id/halo_pill_strain"
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:paddingTop="2dp"
    android:text="Strain --"
    android:textColor="#60A5FA"
    android:textSize="11sp" />
</LinearLayout>
`
      );

      writeIfChanged(
        path.join(resRoot, "layout/halo_widget_coach.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/halo_coach_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="@drawable/halo_widget_bg"
  android:gravity="center_vertical"
  android:orientation="horizontal"
  android:paddingHorizontal="14dp"
  android:paddingVertical="10dp">

  <LinearLayout
    android:layout_width="0dp"
    android:layout_height="wrap_content"
    android:layout_weight="1"
    android:orientation="vertical">

    <TextView
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:text="HALO COACH"
      android:textColor="#9AE6EC"
      android:textSize="12sp"
      android:textStyle="bold" />

    <TextView
      android:id="@+id/halo_coach_sub"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:text="Energy --%  ·  Ready --%"
      android:textColor="#8A99AD"
      android:textSize="11sp" />
  </LinearLayout>

  <TextView
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:background="@drawable/halo_widget_coach_btn"
    android:paddingHorizontal="10dp"
    android:paddingVertical="5dp"
    android:text="Chat"
    android:textColor="#F4F7FB"
    android:textSize="11sp"
    android:textStyle="bold" />
</LinearLayout>
`
      );

      writeIfChanged(
        path.join(kotlinDir, "HaloWidgetRenderer.kt"),
        `package ${pkg}.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import ${pkg}.R

object HaloWidgetRenderer {
  const val PREFS_NAME = "halo_widget_prefs"
  const val ACTION_UPDATE_READY = "${pkg}.ACTION_WIDGET_UPDATE_READY"
  const val ACTION_UPDATE_PILL = "${pkg}.ACTION_WIDGET_UPDATE_PILL"
  const val ACTION_UPDATE_COACH = "${pkg}.ACTION_WIDGET_UPDATE_COACH"

  private fun appIntent(context: Context, uriString: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriString)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun recoveryColor(recoveryPct: Int?): Int {
    if (recoveryPct == null) return Color.parseColor("#8A99AD")
    return when {
      recoveryPct >= 67 -> Color.parseColor("#38D399")
      recoveryPct >= 34 -> Color.parseColor("#FBBF24")
      else -> Color.parseColor("#F87171")
    }
  }

  fun updateAll(context: Context) {
    try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val hasData = prefs.getBoolean("hasData", false)
      val day = prefs.getString("day", "--") ?: "--"
      val energyPct = if (prefs.contains("energyPct")) prefs.getInt("energyPct", 0) else null
      val recoveryPct = if (prefs.contains("recoveryPct")) prefs.getInt("recoveryPct", 0) else null
      val strain = if (prefs.contains("strain")) prefs.getFloat("strain", -1f).takeIf { it >= 0f } else null
      val sleepPct = if (prefs.contains("sleepPct")) prefs.getInt("sleepPct", 0) else null
      val hrvMs = if (prefs.contains("hrvMs")) prefs.getInt("hrvMs", 0) else null
      val rhrBpm = if (prefs.contains("rhrBpm")) prefs.getInt("rhrBpm", 0) else null

      val mgr = AppWidgetManager.getInstance(context) ?: return

      val readyIds = mgr.getAppWidgetIds(ComponentName(context, HaloReadyWidgetProvider::class.java))
      if (readyIds != null && readyIds.isNotEmpty()) {
        val views = RemoteViews(context.packageName, R.layout.halo_widget_ready)
        views.setTextViewText(R.id.halo_ready_day, day)
        views.setTextViewText(R.id.halo_energy_val, energyPct?.let { "\${it}%" } ?: "--%")
        views.setTextViewText(
          R.id.halo_energy_sub,
          if (hasData && energyPct != null) "Remaining readiness" else "Sync to load"
        )
        views.setTextViewText(R.id.halo_recovery_val, recoveryPct?.let { "\${it}%" } ?: "--%")
        views.setTextColor(R.id.halo_recovery_val, recoveryColor(recoveryPct))
        views.setTextViewText(
          R.id.halo_strain_val,
          strain?.let { String.format(java.util.Locale.US, "%.1f", it) } ?: "--"
        )
        views.setTextViewText(R.id.halo_sleep_val, sleepPct?.let { "\${it}%" } ?: "--%")
        views.setTextViewText(
          R.id.halo_vitals_val,
          "HRV \${hrvMs?.toString() ?: "--"} ms  ·  RHR \${rhrBpm?.toString() ?: "--"} bpm"
        )
        views.setOnClickPendingIntent(R.id.halo_ready_root, appIntent(context, "pulse://", 101))
        views.setOnClickPendingIntent(R.id.halo_ready_coach_btn, appIntent(context, "pulse://coach", 102))
        mgr.updateAppWidget(readyIds, views)
      }

      val pillIds = mgr.getAppWidgetIds(ComponentName(context, HaloPillWidgetProvider::class.java))
      if (pillIds != null && pillIds.isNotEmpty()) {
        val views = RemoteViews(context.packageName, R.layout.halo_widget_pill)
        views.setTextViewText(R.id.halo_pill_energy, energyPct?.let { "\${it}%" } ?: "--%")
        views.setTextViewText(R.id.halo_pill_ready, "Ready \${recoveryPct?.let { "\${it}%" } ?: "--%"}")
        views.setTextColor(R.id.halo_pill_ready, recoveryColor(recoveryPct))
        views.setTextViewText(
          R.id.halo_pill_strain,
          "Strain \${strain?.let { String.format(java.util.Locale.US, "%.1f", it) } ?: "--"}"
        )
        views.setOnClickPendingIntent(R.id.halo_pill_root, appIntent(context, "pulse://", 103))
        mgr.updateAppWidget(pillIds, views)
      }

      val coachIds = mgr.getAppWidgetIds(ComponentName(context, HaloCoachWidgetProvider::class.java))
      if (coachIds != null && coachIds.isNotEmpty()) {
        val views = RemoteViews(context.packageName, R.layout.halo_widget_coach)
        views.setTextViewText(
          R.id.halo_coach_sub,
          "Energy \${energyPct?.let { "\${it}%" } ?: "--%"}  ·  Ready \${recoveryPct?.let { "\${it}%" } ?: "--%"}"
        )
        views.setOnClickPendingIntent(R.id.halo_coach_root, appIntent(context, "pulse://coach", 104))
        mgr.updateAppWidget(coachIds, views)
      }
    } catch (_: Throwable) {
      // Ignore widget update errors during sync or boot
    }
  }
}
`
      );

      writeIfChanged(
        path.join(kotlinDir, "HaloReadyWidgetProvider.kt"),
        `package ${pkg}.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

class HaloReadyWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    HaloWidgetRenderer.updateAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == HaloWidgetRenderer.ACTION_UPDATE_READY || intent.action == AppWidgetManager.ACTION_APPWIDGET_UPDATE) {
      HaloWidgetRenderer.updateAll(context)
    }
  }
}
`
      );

      writeIfChanged(
        path.join(kotlinDir, "HaloPillWidgetProvider.kt"),
        `package ${pkg}.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

class HaloPillWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    HaloWidgetRenderer.updateAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == HaloWidgetRenderer.ACTION_UPDATE_PILL || intent.action == AppWidgetManager.ACTION_APPWIDGET_UPDATE) {
      HaloWidgetRenderer.updateAll(context)
    }
  }
}
`
      );

      writeIfChanged(
        path.join(kotlinDir, "HaloCoachWidgetProvider.kt"),
        `package ${pkg}.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

class HaloCoachWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    HaloWidgetRenderer.updateAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == HaloWidgetRenderer.ACTION_UPDATE_COACH || intent.action == AppWidgetManager.ACTION_APPWIDGET_UPDATE) {
      HaloWidgetRenderer.updateAll(context)
    }
  }
}
`
      );

      return mod;
    },
  ]);

  return config;
}

module.exports = withHaloWidget;
