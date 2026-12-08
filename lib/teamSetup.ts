import { useEffect, useState } from 'react';

import { storage } from '@/lib/storage';

/**
 * "Finish setting up" for new teams (docs/flow-improvements-plan.md, change 4). Worked out from what the team already
 * has; nothing is stored on the server. Hiding the card is remembered per device.
 */

/** Only teams created in the last 30 days get the card, so older teams that happen to have no events aren't nagged. */
export const SETUP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export type SetupStepKey = 'created' | 'invite' | 'event';

export interface SetupStep {
  key: SetupStepKey;
  title: string;
  detail: string;
  done: boolean;
}

export interface SetupInput {
  createdAt: string;
  memberCount: number;
  /** The team has at least one event on the schedule. */
  hasEvent: boolean;
  /** Admin or co-manager. */
  canManage: boolean;
  /** An invite was sent from this phone (it counts even before anyone joins). */
  inviteShared?: boolean;
}

export function setupSteps({ memberCount, hasEvent, inviteShared = false }: Pick<SetupInput, 'memberCount' | 'hasEvent' | 'inviteShared'>): SetupStep[] {
  const others = memberCount - 1;
  return [
    { key: 'created', title: 'Create the team', detail: 'Done', done: true },
    {
      key: 'invite',
      title: 'Invite people',
      detail:
        others > 0
          ? `${others} ${others === 1 ? 'person' : 'people'} joined`
          : inviteShared
            ? 'Invite sent. Nobody has joined yet.'
            : 'Share a link, a QR code or the join code',
      done: others > 0 || inviteShared,
    },
    {
      key: 'event',
      title: 'Add an event',
      detail: hasEvent ? 'On the schedule' : 'A practice or a game; repeating is fine',
      done: hasEvent,
    },
  ];
}

/** Whether the team should show the card at all (before the per-device hide). */
export function needsSetup(input: SetupInput, now: number = Date.now()): boolean {
  if (!input.canManage) return false;
  const created = new Date(input.createdAt).getTime();
  if (Number.isNaN(created) || now - created > SETUP_WINDOW_MS) return false;
  return setupSteps(input).some((s) => !s.done);
}

/** The first step still to do, or null. */
export function nextSetupStep(steps: SetupStep[]): SetupStep | null {
  return steps.find((s) => !s.done) ?? null;
}

/** "Next: invite people. Then add an event." */
export function setupHint(steps: SetupStep[]): string {
  const todo = steps.filter((s) => !s.done);
  if (todo.length === 0) return 'Your team is set up.';
  const [first, second] = todo;
  const lower = (s: SetupStep) => s.title.charAt(0).toLowerCase() + s.title.slice(1);
  return second ? `Next: ${lower(first)}. Then ${lower(second)}.` : `Next: ${lower(first)}.`;
}

// Per-device flags: the card was hidden, or an invite was sent from the invite sheet.
type Flag = 'hidden' | 'invited';
const flagKey = (flag: Flag, groupId: string) => (flag === 'hidden' ? `teamSetupHidden.${groupId}` : `teamSetupInvited.${groupId}`);
const listeners = new Set<() => void>();

async function readFlag(flag: Flag, groupId: string): Promise<boolean> {
  return (await storage.getItem(flagKey(flag, groupId))) === '1';
}

async function setFlag(flag: Flag, groupId: string): Promise<void> {
  await storage.setItem(flagKey(flag, groupId), '1');
  listeners.forEach((l) => l());
}

/** Remember that an invite went out (Messages, share sheet, copied link or code), so the invite step ticks. */
export function markInviteShared(groupId: string): void {
  void setFlag('invited', groupId);
}

export function hideSetup(groupId: string): void {
  void setFlag('hidden', groupId);
}

/**
 * The per-device flags for these teams. `ready` is false until read, so the card doesn't flash. Every screen using it
 * updates when a flag changes anywhere (Home stays mounted while the team screen is open).
 */
export function useSetupFlags(groupIds: string[]): { hidden: Set<string>; invited: Set<string>; ready: boolean } {
  const key = groupIds.join(',');
  const [state, setState] = useState<{ hidden: Set<string>; invited: Set<string>; ready: boolean }>({
    hidden: new Set(),
    invited: new Set(),
    ready: groupIds.length === 0,
  });

  useEffect(() => {
    let live = true;
    const ids = key ? key.split(',') : [];
    const load = () =>
      Promise.all(ids.map(async (id) => [id, await readFlag('hidden', id), await readFlag('invited', id)] as const)).then((rows) => {
        if (!live) return;
        setState({
          hidden: new Set(rows.filter(([, h]) => h).map(([id]) => id)),
          invited: new Set(rows.filter(([, , i]) => i).map(([id]) => id)),
          ready: true,
        });
      });
    void load();
    listeners.add(load);
    return () => {
      live = false;
      listeners.delete(load);
    };
  }, [key]);

  return state;
}
