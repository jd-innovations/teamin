/**
 * Signals that arrive on the person's private `user:{id}` Realtime topic. lib/messages owns that one channel (a topic
 * joined twice on one socket misbehaves) and re-emits the events other features care about here.
 */
type UserEvent = 'activity';

const listeners = new Map<UserEvent, Set<() => void>>();

export function onUserEvent(event: UserEvent, fn: () => void): () => void {
  const set = listeners.get(event) ?? new Set();
  set.add(fn);
  listeners.set(event, set);
  return () => {
    set.delete(fn);
  };
}

export function emitUserEvent(event: UserEvent): void {
  listeners.get(event)?.forEach((fn) => fn());
}
