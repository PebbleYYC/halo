// Copy that names where Halo reads data from (#239). Plain strings, so tests can import it without React Native.

export type DataSource = "health_connect" | "google" | "demo" | null;

/** Google Health when that's the source, else Health Connect. */
export const sourceName = (source: DataSource) => (source === "google" ? "Google Health" : "Health Connect");

/** Web: "Workouts appear after Fitbit syncs them." Names the app's source. */
export const noActivitiesToday = (source: DataSource) => `No activities yet today. Workouts appear once they reach ${sourceName(source)}.`;
