import { useCallback, useEffect, useState } from 'react';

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
}

export function setupSteps({ memberCount, hasEvent }: Pick<SetupInput, 'memberCount' | 'hasEvent'>): SetupStep[] {
  const others = memberCount - 1;
  return [
    { key: 'created', title: 'Create the team', detail: 'Done', done: true },
    {
      key: 'invite',
      title: 'Invite people',
      detail: others > 0 ? `${others} ${others === 1 ? 'person' : 'people'} joined` : 'Share a link, a QR code or the join code',
      done: others > 0,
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

const hiddenKey = (groupId: string) => `teamSetupHidden.${groupId}`;

export async function isSetupHidden(groupId: string): Promise<boolean> {
  return (await storage.getItem(hiddenKey(groupId))) === '1';
}

export async function hideSetup(groupId: string): Promise<void> {
  await storage.setItem(hiddenKey(groupId), '1');
}

/**
 * Which of these teams had the card hidden on this device. `ready` is false until read, so the card doesn't flash.
 */
export function useHiddenSetups(groupIds: string[]): { hidden: Set<string>; ready: boolean; hide: (groupId: string) => void } {
  const key = groupIds.join(',');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(groupIds.length === 0);

  useEffect(() => {
    let live = true;
    const ids = key ? key.split(',') : [];
    Promise.all(ids.map(async (id) => [id, await isSetupHidden(id)] as const)).then((rows) => {
      if (!live) return;
      setHidden(new Set(rows.filter(([, h]) => h).map(([id]) => id)));
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [key]);

  const hide = useCallback((groupId: string) => {
    setHidden((prev) => new Set(prev).add(groupId));
    void hideSetup(groupId);
  }, []);

  return { hidden, ready, hide };
}
