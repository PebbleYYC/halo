// Info-sheet copy for the Health screens, ported from Halo's health/monitor/page.tsx and health/stress/page.tsx.
// Final copy: do not reword.
import * as React from "react";
import { alpha } from "@/lib/utils";
import { InfoRows, Txt, useTheme, type InfoContent } from "@/ui";

function Body({ children }: { children: string }) {
  const { c } = useTheme();
  return (
    <Txt role="body" color={alpha(c.foreground, 0.85)}>
      {children}
    </Txt>
  );
}

export const MONITOR_INFO: InfoContent = {
  title: "About Health Monitor",
  body: (
    <Body>
      Health Monitor compares last night’s vitals with your personal normal range: the data’s own range where it comes with one (Health Connect’s doesn’t), else your baseline plus or minus two standard deviations. Blood oxygen also flags anything below 95%. A change in several vitals at once can be an early sign of illness. Halo is not a medical device; if you feel unwell, talk to a doctor.
    </Body>
  ),
};

/** The three stress levels with their swatches (the web's LEVELS). */
export const STRESS_LEVELS = [
  { token: "stressLow", text: "Low, 0.0–0.9: you might be feeling calm, relaxed or sleepy." },
  { token: "stressMedium", text: "Medium, 1.0–1.9: neutral, alert or mildly activated." },
  { token: "stressHigh", text: "High, 2.0–3.0: excited, stressed or highly activated." },
] as const;

function StressLevels() {
  const { c } = useTheme();
  return <InfoRows rows={STRESS_LEVELS.map((l) => [c[l.token], l.text])} />;
}

export const STRESS_INFO: InfoContent = {
  title: "About Stress Monitor",
  body: (
    <>
      <Body>Stress Monitor scores how activated your body is, from 0 to 3, by comparing your heart rate with your daytime resting baseline.</Body>
      <StressLevels />
      <Body>Halo only scores still minutes. Movement, workouts and sleep are left out, so a walk never counts as stress.</Body>
    </>
  ),
};

/** The Health hub cards whose own screens are not in the app yet (Healthspan, Fitness). */
export const COMING_SOON: Record<"healthspan" | "fitness", InfoContent> = {
  healthspan: {
    title: "Coming soon",
    body: <Body>Healthspan’s own screen, with your Halo Age history and what moves it, is coming to the app soon.</Body>,
  },
  fitness: {
    title: "Coming soon",
    body: <Body>Fitness’s own screen, with your VO2 max history and training load, is coming to the app soon.</Body>,
  },
};

/** The Health tab's own info sheet, at its top left like Sleep's and Activity's. */
export const HEALTH_INFO: InfoContent = {
  title: "About Health",
  body: "Health gathers the slower signals: Halo Age (updated weekly), today's Recovery, your vitals, stress, headache risk, fitness, heart rate and food. Each card opens its own page with the details and history.",
};

export const BODY_MAP_INFO: InfoContent = {
  title: "About the Body map",
  body: (
    <Body>
      The Body map shows your body in 3D. Switch between the body and an x-ray, and tap where it hurts to mark it; your marks stay on this phone. Headaches, back pain and other symptoms you log in the Journal show on the figure for three days. The heart, lungs and brain carry last night’s readings against your own range, the glow is today’s Recovery, and the figure’s build follows your BMI and body fat. Anatomy from BodyParts3D, © The Database Center for Life Science (CC BY 4.0), and Z-Anatomy (CC BY-SA 4.0). The figure follows the sex in your profile. The man and the woman are from MakeHuman (CC0); the anatomy inside is an adult reference body, fitted to each. Make it look like you reads one full-length photo on this phone (MoveNet, BlazePose and FaceMesh, via TensorFlow.js), fits the figure to your outline and wraps the photo onto it, hair included. The photo is kept on this phone with the figure and never sent anywhere; Standard figure deletes it. Halo is not a medical device; if something hurts badly or doesn’t go away, see a doctor.
    </Body>
  ),
};
