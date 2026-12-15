package app.halo.air

import android.content.Context
import android.os.Handler
import android.os.Looper
import dev.airpulse.fitbit_air.AirBattery
import dev.airpulse.fitbit_air.AirHapticCommand
import dev.airpulse.fitbit_air.AirHapticDispatcher
import dev.airpulse.fitbit_air.AirHapticKind
import dev.airpulse.fitbit_air.FitbitAir
import dev.airpulse.fitbit_air.FitbitAirException
import dev.airpulse.fitbit_air.HapticChangeResult
import dev.airpulse.fitbit_air.HapticIntensity
import dev.airpulse.fitbit_air.TapResult
import dev.airpulse.fitbit_air.VibrationResult

/**
 * One FitbitAir (fitbit-air's Flutter-free core) for the whole process: the app's screens and the notification relay
 * share it, so commands never race for the Air's channel. Every call runs on the main thread, as the library requires.
 * Notification buzzes go through its dispatcher, which queues, spaces and dedupes them; a call's ring holds one secure
 * session and pulses until stopped.
 */
object AirHost {
  private val main = Handler(Looper.getMainLooper())
  private var air: FitbitAir? = null
  private var dispatcher: AirHapticDispatcher? = null

  class AirError(val code: String, message: String) : Exception(message)

  private fun air(context: Context): FitbitAir = air ?: FitbitAir(context.applicationContext).also { air = it }

  private fun <T> answer(done: (Result<Any?>) -> Unit, convert: (T) -> Any?): (Result<T>) -> Unit = { r ->
    done(r.fold({ Result.success(convert(it)) }, { e -> Result.failure(AirError((e as? FitbitAirException)?.code ?: "AIR", e.message ?: "Fitbit Air failed.")) }))
  }

  private fun batteryMap(b: AirBattery) = mapOf("percent" to b.percent, "onCharger" to b.onCharger, "voltageMillivolts" to b.voltageMillivolts)

  /** Runs one command by name for the app's JS; `done` gets the result or an AirError, on the main thread. */
  fun call(context: Context, method: String, args: Map<String, Any?>?, done: (Result<Any?>) -> Unit) {
    main.post {
      try {
        val a = air(context)
        when (method) {
          "isAirPaired" -> a.isAirPaired(answer<Boolean>(done) { it })
          "isAirConnected" -> a.isAirConnected(answer<Boolean>(done) { it })
          "readBattery" -> a.readBattery(answer<AirBattery>(done) { b -> batteryMap(b) })
          "getHapticIntensity" -> a.getHapticIntensity(answer<HapticIntensity>(done) { i -> mapOf("intensity" to i.wireValue) })
          "setHapticIntensity" -> {
            val i = HapticIntensity.fromWireValue((args?.get("intensity") as? Number)?.toInt() ?: 2)
            a.setHapticIntensity(i, answer<HapticChangeResult>(done) { r -> mapOf("intensity" to r.currentIntensity.wireValue, "verified" to r.verified) })
          }
          "tap" -> a.tap(null, answer<TapResult>(done) { r -> mapOf("intensity" to r.intensity.wireValue) })
          "vibrate" -> a.vibrate(answer<VibrationResult>(done) { r -> mapOf("restored" to r.restored) })
          else -> done(Result.failure(AirError("NOT_IMPLEMENTED", "$method is not available.")))
        }
      } catch (t: Throwable) {
        done(Result.failure(AirError("UNAVAILABLE", t.message ?: "The Air transport could not start.")))
      }
    }
  }

  /** A notification's buzz, queued and spaced by the dispatcher; the same key twice is one buzz. */
  fun buzz(context: Context, source: String, key: String, twice: Boolean, done: (String) -> Unit = {}) {
    main.post {
      try {
        val d = dispatcher ?: AirHapticDispatcher(air(context)).also { dispatcher = it }
        val cmd = AirHapticCommand.fromEventKey(source, key, System.currentTimeMillis() + 30_000, if (twice) AirHapticKind.PREVIEW else AirHapticKind.TAP)
        d.submit(cmd) { r -> done(r.status.name) }
      } catch (t: Throwable) {
        done("FAILED")
      }
    }
  }

  /** A ringing call: pulses about every [gapMillis] in one secure session until [stopRing] or a minute passes. */
  fun ring(context: Context, gapMillis: Long, done: (Result<Int>) -> Unit) {
    main.post {
      try {
        air(context).ring(null, gapMillis, 60_000, null) { r -> done(r.map { it.pulses }) }
      } catch (t: Throwable) {
        done(Result.failure(t))
      }
    }
  }

  /**
   * Keeps a listen-only link to the Air open while the relay has anything to buzz for, so a notification's buzz
   * reuses it instead of connecting first (about half a second instead of several). It never writes on its own and
   * Google Health keeps syncing; Android reconnects it when the Air comes back into range.
   */
  fun warm(context: Context, on: Boolean) {
    main.post {
      try {
        if (on || air != null) air(context).keepLinkWarm(on) { r -> r.exceptionOrNull()?.let { android.util.Log.w("HaloAir", "warm link: ${it.message}") } }
      } catch (t: Throwable) {
        android.util.Log.w("HaloAir", "warm link: ${t.message}")
      }
    }
  }

  fun stopRing() {
    main.post { air?.stopRing() }
  }
}
