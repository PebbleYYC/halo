# Halo

A personal recovery, strain and sleep app for Android. Halo reads your Fitbit data from **Health Connect**, syncs your logged food and hydration back to Health Connect, and works everything out on the phone: no server, no account, nothing uploaded.

**Halo is not a medical device.** Its scores are estimates for personal insight, not medical advice.

## What's New in This Fork (`@laith12fuad04-ops`)

- **Afternoon & Midday Wake-Up HRV Capture (`src/health/import.ts`):** Expanded the post-sleep HRV search window (`s.endTs + 300`) and added a full wake-day fallback (`hrvDay`) so irregular or afternoon sleep schedules capture RMSSD readings accurately from Health Connect.
- **Two-Way Health Connect Nutrition & Hydration Sync (`app.json`, `src/health/connect.ts`, `src/queries/log.ts`):** Added `WRITE_NUTRITION` and `WRITE_HYDRATION` permissions along with `insertRecords` write-on-save hooks so meals and water logged in Halo automatically sync back to Health Connect (for Google Health / Fitbit and third-party trackers) without double-counting.

## Screenshots

Taken with Halo's built-in demo data (a generated person, not real health data), in the light and dark themes.

<table>
  <tr>
    <td><img src="docs/screenshots/light/today.png" width="250" alt="Today: Recovery, Sleep and Strain rings, the day's insight and the day in review, with Liquid Glass bars"></td>
    <td><img src="docs/screenshots/light/sleep.png" width="250" alt="Sleep: time asleep, last night's sleep stages chart and the time in each stage"></td>
    <td><img src="docs/screenshots/light/activity.png" width="250" alt="Activity: Day Strain against today's target, heart-rate zones, strength time and steps"></td>
  </tr>
  <tr>
    <td align="center">Today</td><td align="center">Sleep</td><td align="center">Activity</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/dark/health.png" width="250" alt="Halo Age: 2.8 years younger than actual age, and the Pace of Aging, dark theme"></td>
    <td><img src="docs/screenshots/dark/recovery.png" width="250" alt="Recovery: 74% and what shaped it, HRV and resting heart rate against normal, dark theme"></td>
    <td><img src="docs/screenshots/dark/monitor.png" width="250" alt="Health Monitor: last night's vitals, five of five within range, dark theme"></td>
  </tr>
  <tr>
    <td align="center">Halo Age (dark)</td><td align="center">Recovery (dark)</td><td align="center">Health Monitor (dark)</td>
  </tr>
</table>

## What it shows

- **Today**: Recovery, Strain and Sleep at a glance, daily goals, your journal and nutrition, the week in review.
- **Sleep**: Sleep Performance (hours against your need, consistency, efficiency and sleep stress), sleep need and debt, stages and timeline, and a bedtime planner.
- **Activity**: Day Strain and its heart-rate and muscular parts, workouts with Training Effect, Training Readiness, Training Status and training load, zones and minutes.
- **Health**: Halo Age and Pace of Aging, Recovery, HRV Status, Health Monitor, Stress, Fitness (VO2 max), heart rate, Trends and Nutrition.
- **Journal and Coach**: check-ins and their effect on your scores, a food log from a photo or a few words, weekly and monthly reports, and an AI coach that uses your own provider and key.

How each score is calculated is in the app under More › How Halo works. The research behind the WHOOP- and Garmin-style methods is in [docs/research/whoop-garmin.md](docs/research/whoop-garmin.md).

## Install

1. Download the latest `Halo.apk` from [Releases](../../releases) and open it on your phone. Android asks once to allow installs from that app.
2. Make sure the **Google Health** (Fitbit) app shares its data with Health Connect. On recent Android versions, Health Connect's own screen has **Sync your favourite apps with Google Health › Set up**: allow every data type.
3. Open Halo, enter your profile, tap **Connect Health Connect** and allow every read and write permission, including access to past data and background reads. The first import reads the last 180 days.

Recovery needs 7 nights of HRV before its first score. More › Diagnostics shows what each app has written if a score stays empty.

## Blood oxygen (SpO2)

The Google Health app doesn't share SpO2 with Health Connect, so Halo can read just that from your Google account while everything else still comes from Health Connect: Settings › Data source › Blood oxygen › **Get SpO2 from Google**. It asks for read-only access to health metrics. A night's SpO2 comes from your journal first, then Health Connect, then Google.

This needs a Google Cloud project with the Google Health API enabled and an Android OAuth client for package `app.halo.health` and the SHA-1 of the key that signs your APK (`keytool -list -v -keystore <your keystore>`). If you build your own APK, register your own key's SHA-1, not the one in `src/google/setup.ts`. You can still type SpO2 in by hand under Journal › Log.

## Updates

Halo checks this repository's [latest release](../../releases/latest) each time it opens, and in the background. When there's a newer version it shows a notification once and the update dialog every time you open the app, and **Update** downloads the release's APK and opens Android's installer (the first time, Android asks you to allow installs from Halo). The update installs over your current app and keeps your data. More › About › Check for updates checks at once.

For a release to be offered, its tag must be a higher version than the installed app (`v1.23.0`, matching `app.json`) and it must have the signed `.apk` attached.

## Building your own APK

The **Build APK** workflow (on every push to main, or Actions tab › Build APK › Run workflow) builds a signed APK in the cloud, bumps the version and publishes it as a release, so Halo's in-app updater offers it. It signs with `signing/halo-release.p12`, whose password lives in the `KEYSTORE_PASSWORD` repository secret. Every release must be signed with that same key, or Android won't install it over the previous one.

## Report a bug

Open an [issue](../../issues/new). Include your phone model, Android version, Halo version (More › About) and what you did, what you expected and what happened.

## Privacy

Everything stays on your phone and in your local Android Health Connect store. Halo reads Health Connect and writes only Nutrition and Hydration entries that you log in Halo back to Health Connect. Two things leave the phone, only when you use them, and only to the AI provider you chose with your own API key: Coach questions (with the numbers its tools look up), and a food photo or description you ask Halo to estimate. The photo is scaled down, sent once and not kept.

Each time it opens, and in the background, Halo asks GitHub for its latest release, to tell you when an update is out. That request carries no health data or account; turn it off in Settings › Notifications › App updates.

## Develop

```sh
npm install --legacy-peer-deps     # react-dom peer clash in the Expo 57 tree
npm test                           # vitest
npx tsc --noEmit -p .
npx eslint src app
