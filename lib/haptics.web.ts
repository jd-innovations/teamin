/**
 * Web: no haptics. expo-haptics' web fallback (navigator.vibrate, or a hidden switch input on
 * iOS Safari) isn't worth the side effects for this app. Same shape as lib/haptics.ts.
 */
const none = () => undefined;

export const haptics = {
  selection: none,
  press: none,
  tap: none,
  success: none,
  warning: none,
  error: none,
};
