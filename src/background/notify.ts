// Local notifications through expo-notifications (SDK 57): the "Halo" channel, the Android 13+ POST_NOTIFICATIONS
// request, sending one now, clearing the check-in reminders (set in checkIn.ts) and the bedtime reminder's. No push server: every notification is composed on the
// phone. No React in here, so the background task can import it; the tap → screen hook is in links.ts.
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { CHECK_IN_PREFIX } from "./checkInPlan";

export const CHANNEL_ID = "pulse";
/** The daily reminder's old fixed identifier, cleared with the per-day ones (checkInPlan.ts). */
export const CHECK_IN_ID = "pulse.checkin";
/** The bedtime reminder's, re-planned after every run (smart.ts's planBedtime). */
export const BEDTIME_ID = "pulse.bedtime";

let handlerInstalled = false;
/** Shows notifications that arrive while Halo is in the foreground too (expo-notifications drops them otherwise). */
export function installNotificationHandler(): void {
  if (handlerInstalled) return;
  handlerInstalled = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

let channel: Promise<void> | null = null;
/** Creates the "Halo" channel once per process. Android 13 shows its permission prompt only once a channel exists. */
export function ensureChannel(): Promise<void> {
  channel ??=
    Platform.OS === "android"
      ? Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: "Halo", importance: Notifications.AndroidImportance.DEFAULT }).then(() => undefined)
      : Promise.resolve();
  return channel;
}

export type NotificationPermission = "granted" | "denied" | "undetermined";

const permissionOf = (s: { granted: boolean; canAskAgain: boolean }): NotificationPermission => (s.granted ? "granted" : s.canAskAgain ? "undetermined" : "denied");

export async function notificationPermission(): Promise<NotificationPermission> {
  try {
    return permissionOf(await Notifications.getPermissionsAsync());
  } catch {
    return "denied";
  }
}

/** Shows the system prompt (Android 13+; granted outright on older versions). */
export async function askNotificationPermission(): Promise<NotificationPermission> {
  try {
    await ensureChannel();
    return permissionOf(await Notifications.requestPermissionsAsync());
  } catch {
    return "denied";
  }
}

export type Payload = { title: string; body: string; url: string };

/** Shows `payload` now; a tap opens `url`. Never throws; false when it couldn't be shown. */
export async function sendNow(p: Payload): Promise<boolean> {
  try {
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      content: { title: p.title, body: p.body, data: { url: p.url } },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
    });
    return true;
  } catch (e) {
    console.warn("[notify]", e instanceof Error ? e.message : String(e));
    return false;
  }
}

/** Clears the check-in reminders: the old fixed daily one and each day's (checkIn.ts). */
export async function cancelCheckIn(): Promise<void> {
  const ids = await Notifications.getAllScheduledNotificationsAsync()
    .then((all) => all.map((n) => n.identifier).filter(isCheckInId))
    .catch(() => [CHECK_IN_ID]);
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
}

const isCheckInId = (id: string) => id === CHECK_IN_ID || id.startsWith(CHECK_IN_PREFIX);

/** Whether the reminder is on the system's schedule (Settings shows it). */
export async function isCheckInScheduled(): Promise<boolean> {
  try {
    return (await Notifications.getAllScheduledNotificationsAsync()).some((n) => isCheckInId(n.identifier));
  } catch {
    return false;
  }
}

/** (Re)schedules the bedtime reminder for `at` (unix seconds), replacing any earlier one. Never throws; false when it couldn't. */
export async function scheduleBedtime(p: Payload & { at: number }): Promise<boolean> {
  try {
    await ensureChannel();
    await Notifications.cancelScheduledNotificationAsync(BEDTIME_ID).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: BEDTIME_ID,
      content: { title: p.title, body: p.body, data: { url: p.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at * 1000, channelId: CHANNEL_ID },
    });
    return true;
  } catch (e) {
    console.warn("[notify] bedtime", e instanceof Error ? e.message : String(e));
    return false;
  }
}

export async function cancelBedtime(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(BEDTIME_ID).catch(() => {});
}
