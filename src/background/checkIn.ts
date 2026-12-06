// The daily check-in reminder on the system's schedule: one notification per day, set CHECK_IN_DAYS ahead, so a day
// already checked in gets none (checkInPlan.ts decides). Re-planned at boot, after a settings change, after a check-in,
// when Halo is put away, and topped up by the background task. No React: imported headless. Never throws.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { parseTime } from "./decide";
import { CHECK_IN_DAYS, CHECK_IN_TOP_UP_DAYS, dayOf, planCheckIns } from "./checkInPlan";
import { cancelCheckIn, CHANNEL_ID, ensureChannel, notificationPermission } from "./notify";
import { backgroundStore } from "./runSync";
import { readSettings, type BackgroundSettings } from "./settings";

const THROUGH_KEY = "halo.checkin.scheduledThrough";

/** Days in the last two (yesterday, today) with a check-in answer: the only ones a reminder ahead can ask about. */
async function doneDays(now: Date): Promise<Set<string>> {
  const from = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  try {
    const store = await backgroundStore();
    return new Set((await store.allJournal()).filter((e) => e.day >= from).map((e) => e.day));
  } catch {
    return new Set();
  }
}

/** The reminder set again to match the settings: on (each day not yet checked in) or off. */
export async function applyCheckIn(s: Pick<BackgroundSettings, "checkIn" | "checkInTime">): Promise<void> {
  try {
    const t = parseTime(s.checkInTime);
    await cancelCheckIn();
    if (!s.checkIn || !t || (await notificationPermission()) !== "granted") {
      await AsyncStorage.removeItem(THROUGH_KEY).catch(() => {});
      return;
    }
    await ensureChannel();
    const now = new Date();
    for (const slot of planCheckIns(t.hour, t.minute, now, await doneDays(now))) {
      await Notifications.scheduleNotificationAsync({
        identifier: slot.id,
        content: { title: slot.title, body: slot.body, data: { url: slot.url } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: slot.at, channelId: CHANNEL_ID },
      });
    }
    await AsyncStorage.setItem(THROUGH_KEY, String(now.getTime() + CHECK_IN_DAYS * 86_400_000)).catch(() => {});
  } catch (e) {
    console.warn("[check-in]", e instanceof Error ? e.message : String(e));
  }
}

/** After a check-in, or when Halo is put away: a day now done loses its reminder. */
export async function replanCheckIn(): Promise<void> {
  try {
    const s = await readSettings();
    if (s.checkIn) await applyCheckIn(s);
  } catch {
    // Best effort: the reminder already set stays.
  }
}

/** From the background task: the next days set once fewer than a week are left. Cheap otherwise. */
export async function topUpCheckIn(): Promise<void> {
  const through = await AsyncStorage.getItem(THROUGH_KEY).catch(() => null);
  if (through && Number(through) - Date.now() > CHECK_IN_TOP_UP_DAYS * 86_400_000) return;
  await replanCheckIn();
}
