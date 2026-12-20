# Halo

A personal recovery, strain and sleep app for Android. Halo reads your Fitbit data from **Health Connect** and works everything out on the phone: no server, no account, nothing uploaded.

This is [PebbleYYC](https://github.com/PebbleYYC)'s fork of [S0ulArk/halo](https://github.com/S0ulArk/halo), built around a Pixel and a Fitbit Air. It adds the features below and ships its own signed releases.

**Halo is not a medical device.** Its scores are estimates for personal insight, not medical advice.

## Screenshots

In the light and dark themes. Names, photos and personal details are removed.

<table>
  <tr>
    <td><img src="docs/screenshots/light/today.png" width="250" alt="Today: Recovery, Sleep and Strain rings and the day's first insight"></td>
    <td><img src="docs/screenshots/dark/sleep.png" width="250" alt="Sleep: last night's Sleep Performance and time asleep against the usual range"></td>
    <td><img src="docs/screenshots/light/activity.png" width="250" alt="Activity: Day Strain so far against today's Strain Target"></td>
  </tr>
  <tr>
    <td align="center">Today</td><td align="center">Sleep (dark)</td><td align="center">Activity</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/light/monitor.png" width="250" alt="Health Monitor: last night's vitals, five of five within range"></td>
    <td><img src="docs/screenshots/dark/headache.png" width="250" alt="Headache risk: today's risk from the weather, and tomorrow's forecast"></td>
    <td><img src="docs/screenshots/dark/weekly.png" width="250" alt="Weekly report: average Recovery, Sleep and Strain against last week"></td>
  </tr>
  <tr>
    <td align="center">Health Monitor</td><td align="center">Headache risk (dark)</td><td align="center">Weekly report (dark)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/dark/activities.png" width="250" alt="Activities: the last 30 days of workouts and what each costs Recovery"></td>
    <td><img src="docs/screenshots/dark/fitbit-air.png" width="250" alt="Fitbit Air settings: the band's battery, vibration strength and test buzz"></td>
    <td><img src="docs/screenshots/dark/today.png" width="250" alt="Today in the dark theme"></td>
  </tr>
  <tr>
    <td align="center">Activities (dark)</td><td align="center">Fitbit Air (dark)</td><td align="center">Today (dark)</td>
  </tr>
</table>

## What it shows

- **Today**: Recovery, Strain and Sleep at a glance, daily goals, your journal and nutrition, the week in review.
- **Sleep**: Sleep Performance (hours against your need, consistency, efficiency and sleep stress), sleep need and debt, stages and timeline, and a bedtime planner.
- **Activity**: Day Strain and its heart-rate and muscular parts, workouts with Training Effect, Training Readiness, Training Status and training load, zones and minutes.
- **Health**: Halo Age and Pace of Aging, Recovery, HRV Status, Health Monitor, Stress, Fitness (VO2 max), heart rate, Trends and Nutrition.
- **Journal and Coach**: check-ins and their effect on your scores, a food log from a photo or a few words, weekly and monthly reports, and an AI coach that uses your own provider and key.

## What this fork adds

- **Fitbit Air**: reminders buzz the band; battery and vibration strength in Settings; phone notifications relayed to the band, with calls ringing until you answer and message bursts buzzing once.
- **Medicine**: reminders with Taken and Snooze, stacks logged in one tap, a dose logged early skips its reminder, and dose timing in Insights.
- **Sick mode**: Halo notices illness from your logged symptoms (including congestion, sore throat and allergies) and goes easy on targets and alerts until you're better.
- **Coach patterns and memory**: the AI finds correlations in your nights, workouts and journal on its own, and remembers what you tell it, on the phone.
- **Energy balance**: whether today is heading for a deficit, maintenance or a surplus.
- **Headache risk**: weather pressure, humidity and temperature swings alongside your sleep, Recovery, stress and alcohol.
- **Body map**: your body in 3D under Health Monitor. Switch between skin, muscles, bones and joints, and nerves; tap where it hurts (a headache by where it sits); Journal symptoms appear on their own; last night's vitals sit on the heart, lungs and brain. A male or female figure, from your profile. Marks stay on the phone.
- **Google Health supplement**: blood oxygen and second-by-second heart rate from Google where Health Connect misses them.
- **Today follows waking**: after midnight, Today stays on the day you're still up in until your night's sleep syncs or 05:00, whichever comes first.
- **Background sync** that keeps up with Health Connect, and recorded workouts that count without journaling.

How each score is calculated is in the app under More › How Halo works. The research behind the WHOOP- and Garmin-style methods is in [docs/research/whoop-garmin.md](docs/research/whoop-garmin.md).

## Install

1. Download the latest `Halo.apk` from [Releases](../../releases) and open it on your phone. Android asks once to allow installs from that app.
2. Make sure the **Google Health** (Fitbit) app shares its data with Health Connect. On recent Android versions, Health Connect's own screen has **Sync your favourite apps with Google Health › Set up**: allow every data type.
3. Open Halo, enter your profile, tap **Connect Health Connect** and allow every permission, including access to past data. The first import reads the last 180 days.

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

Open an [issue](https://github.com/PebbleYYC/halo/issues/new). Include your phone model, Android version, Halo version (More › About) and what you did, what you expected and what happened.

## Privacy

Everything stays on your phone. Halo reads Health Connect and never writes to it. A few things leave the phone, only when you use them:

- **Your AI provider**, with your own API key: Coach questions (with the numbers its tools look up), Coach patterns, and a food photo or description you ask Halo to estimate. The photo is scaled down, sent once and not kept.
- **Google**, if you turn on the Google Health supplement: Halo reads your blood oxygen and heart rate, read-only.
- **Open-Meteo**, for headache risk: your location rounded to about 10 km, or a city you choose.

The Fitbit Air talks to the phone over Bluetooth only.

Each time it opens, and in the background, Halo asks GitHub for its latest release, to tell you when an update is out. That request carries no health data or account; turn it off in Settings › Notifications › App updates.

## Develop

```sh
npm install --legacy-peer-deps     # react-dom peer clash in the Expo 57 tree
npm test                           # vitest
npx tsc --noEmit -p .
npx eslint src app
```

| Folder | What it is |
|---|---|
| `src/core` | The scoring: algorithms and score formulas, pure TypeScript with tests. |
| `src/pipeline` | The daily pipeline that turns imported rows into stored scores. `SCORING_VERSION` (in `types.ts`) rescores the history when it changes. |
| `src/queries` | The view models each screen reads. |
| `src/health` | Health Connect permissions, the record → row mapping and the sync. |
| `src/data` | Row types, SQLite storage, an in-memory store for tests and the demo-data generator. |
| `src/ui`, `src/screens`, `app/` | The design system and the screens (expo-router). |
| `src/google`, `modules/pulse-google` | The Google Health API supplement: blood oxygen and heart rate. |
| `modules/fitbit-air` | The Fitbit Air transport (fitbit-air's core) and the notification relay. |

### Build the APK

```sh
npm run build:apk                  # expo prebuild + gradlew assembleRelease
```

`android/` is generated by `expo prebuild` and isn't in the repo. Release builds are signed with `~/.pulse-mobile/release.keystore`. The passwords come from `~/.pulse-mobile/keystore.properties` (`storePassword=…`, `keyAlias=…`, `keyPassword=…`) or the `PULSE_KEYSTORE_*` environment variables, never from the repo (see `plugins/withReleaseSigning.js`). Keep that keystore safe: Android only installs an update over an existing install when it's signed with the same key.

## Credits

Halo stands on the work of others.

- **[Halo](https://github.com/S0ulArk/halo)** by [@S0ulArk](https://github.com/S0ulArk). The app this fork is built on: its screens, scoring, design and nearly everything not listed under "What this fork adds".
- **[fitbit-air](https://github.com/ThoreKoritzius/fitbit-air)** by [@ThoreKoritzius](https://github.com/ThoreKoritzius). The Fitbit Air Bluetooth transport in `modules/fitbit-air` is its Kotlin core, used unchanged under the MIT license, with Golden Gate (Apache-2.0) and Mbed TLS. Their notices are in `modules/fitbit-air`.
- **[AirBuzz](https://airbuzz.me/)**. Its ideas shaped the notification relay: calls that ring the band, buzz rules per app and the recent-buzz log.
- **NOOP Forge**. The ideas behind incomplete-night detection, energy balance, Coach memory and strength effort.
- **[laith12fuad04-ops/halo](https://github.com/laith12fuad04-ops/halo)**. The idea of catching an HRV reading taken soon after a late wake-up.
- **[Open-Meteo](https://open-meteo.com/)**. The free weather API behind headache risk.
- **[BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)**, © The Database Center for Life Science, under CC BY 4.0, by way of [ashemag/human-atlas](https://github.com/ashemag/human-atlas). The Body map's skin, muscles, bones, heart and brain, simplified.
- **[Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy)**, under CC BY-SA 4.0. The Body map's joints, nerves and lungs, fitted to the BodyParts3D skeleton; `assets/bodymap/anatomy.bmd` is shared under the same license.
- **[three.js](https://threejs.org/)**, under the MIT license. Draws the Body map.
- **[MakeHuman](https://github.com/makehumancommunity/makehuman)** (CC0): the Body map's two figures, a man and a woman, with their skin, hair, eyebrows, eyelashes and eyes (assets from MakeHuman's system assets, via [ara3d-data](https://www.npmjs.com/package/ara3d-data), CC0), and [MPFB](https://github.com/makehumancommunity/mpfb2)'s CC0 region maps.
- **[MoveNet](https://www.tensorflow.org/hub/tutorials/movenet)**, **[BlazePose](https://github.com/google-ai-edge/mediapipe)** and **[FaceMesh](https://github.com/google-ai-edge/mediapipe)** (Google, Apache 2.0, converted by [@vladmandic/human-models](https://github.com/vladmandic/human-models), MIT) and **[TensorFlow.js](https://github.com/tensorflow/tfjs)** (Apache 2.0): finding the body's joints, outline and face in a photo, on the phone, so the Body map figure can take your outline, skin and hair from one photo.

- **[Pulse](https://github.com/adityaongit/pulse)** by **Aditya Jindal** ([@adityaongit](https://github.com/adityaongit)). Halo began as an Android port of Pulse, a personal recovery, strain and sleep web app for the Fitbit Air. Its screens, daily pipeline, view models, many of its scores (stress, Health Monitor, baselines, the recovery forecast, journal impact, reports) and much of its explanatory text come from Pulse.
- **[noop](https://github.com/ryanbr/noop)** by **NoopApp**. Pulse's recovery, strain, sleep and readiness scoring, which Halo kept in large part (`src/core/scoring/`), is ported from noop's analytics engine.
- **[Hælan](https://github.com/bardesss/haelan)**. Its notes on how the Google Health API behaves shaped the Google source.
- **[OpenStrap analytics](https://github.com/OpenStrap/analytics)**. Its waking-heart-rate floor informed Day Strain's baseline.
- **Published science**: WHOOP's and Garmin/Firstbeat's published methods, patents and white papers, and the peer-reviewed studies cited in the code next to each formula. The sources are listed in [docs/research/whoop-garmin.md](docs/research/whoop-garmin.md).
- **Fonts**: [Figtree](https://fonts.google.com/specimen/Figtree) and [Barlow](https://fonts.google.com/specimen/Barlow), under the SIL Open Font License.

Halo is an independent, non-commercial project. It is not affiliated with, endorsed by or connected to WHOOP, Inc., Garmin Ltd., Firstbeat Analytics, Fitbit or Google. WHOOP, Garmin, Firstbeat, Fitbit and Google are trademarks of their owners and are named here only to describe where a method comes from. Halo's scores are its own implementation of published methods and use no code, data or assets from those companies.

## License

[PolyForm Noncommercial 1.0.0](LICENSE), as Pulse and noop are. You may use, change and share Halo for any noncommercial purpose; selling it, or putting it inside a commercial product, is not allowed. Anyone you share it with must receive the license and these notices:

> Required Notice: Copyright (c) 2026 Aditya Jindal (https://github.com/adityaongit)
>
> Required Notice: Copyright 2026 NoopApp (https://github.com/ryanbr/noop), for the scoring code ported in src/core/scoring/

The Fitbit Air transport in `modules/fitbit-air` keeps its own licenses (MIT, and Apache-2.0 for Golden Gate); see `modules/fitbit-air/THIRD_PARTY_NOTICES.md`.
