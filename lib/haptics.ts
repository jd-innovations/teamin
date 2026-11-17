import * as Haptics from 'expo-haptics';

/**
 * The app's haptic vocabulary (iOS). Use sparingly, per Apple's HIG:
 *   selection - a value changed: chips, option lists, pickers, RSVP, switches
 *   press     - a long-press opened a menu, or a swipe reached its actions
 *   tap       - a light confirmation for small in-place actions (reactions)
 *   success / warning / error - the outcome of an action the user started
 *
 * expo-haptics loads its native module as optional, so on a build made before it was
 * added the calls reject instead of crashing; that rejection is swallowed here.
 * The system "System Haptics" setting is honored by iOS itself.
 * Web: lib/haptics.web.ts (no-op).
 */
function fire(run: () => Promise<void>): void {
  run().catch(() => undefined);
}

export const haptics = {
  selection: () => fire(() => Haptics.selectionAsync()),
  press: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  tap: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
