/**
 * Live Activities (iOS only). This default file is the web / no-op version; the real one is
 * lib/liveActivity.ios.ts. Screens use the same hooks on every platform and hide the controls
 * when `supported` is false.
 */

export interface LiveActivityState {
  /** True on iOS builds that include the widget extension and have Live Activities enabled. */
  supported: boolean;
  /** Event currently shown on the Lock Screen, if any. */
  eventId: string | null;
  /** Show the next "Going" event automatically in the hours before it starts. */
  autoEnabled: boolean;
}

const state: LiveActivityState = { supported: false, eventId: null, autoEnabled: false };

export function useLiveActivity(): LiveActivityState & {
  showEvent: (eventId: string) => Promise<void>;
  hide: () => Promise<void>;
  setAutoEnabled: (enabled: boolean) => void;
} {
  return { ...state, showEvent: async () => {}, hide: async () => {}, setAutoEnabled: () => {} };
}

/** Keeps the Lock Screen activity in step with the schedule. No-op off iOS. */
export function useLiveActivitySync(): void {}

/** How far ahead an event can be put on the Lock Screen. */
export const LIVE_ACTIVITY_WINDOW_MS = 8 * 3_600_000;
