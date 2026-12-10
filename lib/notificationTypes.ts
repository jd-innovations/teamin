/**
 * Every notice the notify function sends, grouped for Admin → Notifications (docs/notification-controls-design.md).
 * `push` / `email`: whether the type uses that channel. `locked`: always sent (safety and account notices), no switch.
 * Keys match notification_switches rows and the notify function's ALWAYS_ON set; log events not listed here (for example
 * broadcast_announcement) map through `switchKeyFor`.
 */
export interface NotificationType {
  key: string;
  label: string;
  description: string;
  push: boolean;
  email: boolean;
  locked?: boolean;
}

export interface NotificationTypeGroup {
  title: string;
  types: NotificationType[];
}

export const NOTIFICATION_GROUPS: NotificationTypeGroup[] = [
  {
    title: 'Messages',
    types: [{ key: 'message', label: 'Chat message', description: 'New message in a team chat or direct chat', push: true, email: false }],
  },
  {
    title: 'Team',
    types: [
      { key: 'event_created', label: 'New event', description: 'An organizer added an event', push: true, email: true },
      { key: 'event_updated', label: 'Event changed', description: 'Time or place changed', push: true, email: true },
      { key: 'event_cancelled', label: 'Event cancelled', description: 'An organizer deleted an upcoming event', push: true, email: true },
      { key: 'event_remind', label: 'Are you going?', description: 'Remind button and automatic reminders', push: true, email: true },
      { key: 'announcement', label: 'Team announcement', description: 'Posted by an organizer', push: true, email: true },
      { key: 'group_join', label: 'New member', description: 'Someone joined your team (admins)', push: true, email: true },
      { key: 'join_request', label: 'Join request', description: 'Someone asked to join (admins)', push: true, email: true },
      { key: 'join_approved', label: 'Request approved', description: 'The person was let in', push: true, email: true },
    ],
  },
  {
    title: 'Marketplace',
    types: [{ key: 'listing_expiring', label: 'Listing expiring', description: '7 days before a listing ends', push: true, email: true }],
  },
  {
    title: 'Safety and account',
    types: [
      { key: 'sanction', label: 'Suspension or ban', description: 'Told about an action on their account', push: true, email: true, locked: true },
      { key: 'appeal_resolved', label: 'Appeal decided', description: 'The outcome of an appeal', push: true, email: true, locked: true },
      { key: 'report_resolved', label: 'Report reviewed', description: '"Thanks for your report"', push: true, email: true, locked: true },
      { key: 'report_filed', label: 'Report alert (moderators)', description: 'Email to the moderation inbox', push: false, email: true },
      { key: 'appeal_filed', label: 'Appeal alert (moderators)', description: 'Email to the moderation inbox', push: false, email: true },
    ],
  },
  {
    title: 'Broadcasts',
    types: [{ key: 'broadcast', label: 'Broadcasts', description: 'Sent from the Broadcasts page', push: true, email: true }],
  },
];

/** Labels for log events, including ones that share a switch. */
export const EVENT_LABEL: Record<string, string> = {
  ...Object.fromEntries(NOTIFICATION_GROUPS.flatMap((g) => g.types.map((t) => [t.key, t.label]))),
  broadcast_announcement: 'Broadcast: announcement',
  broadcast_promotion: 'Broadcast: promotion',
  broadcast_test: 'Broadcast test',
  wallet_redemption: 'Code redeemed',
  join_declined: 'Request declined',
  email: 'Email',
};

/** The switch a logged event belongs to. */
export function switchKeyFor(event: string): string {
  return event.startsWith('broadcast_') && event !== 'broadcast_test' ? 'broadcast' : event;
}

export type SwitchState = Record<string, { push: boolean | null; email: boolean | null }>;

/**
 * Whether this type's channel is paused right now, by its own switch or the 'all' master switch. Locked types and
 * channels a type doesn't use are never paused. Must match `allowed()` in the notify function.
 */
export function isPaused(state: SwitchState, type: NotificationType, channel: 'push' | 'email'): boolean {
  if (type.locked || !type[channel]) return false;
  if (state.all?.[channel] === false) return true;
  return state[type.key]?.[channel] === false;
}
