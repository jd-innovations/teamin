import { io, type Socket } from 'socket.io-client';

import type { Message } from '@/lib/mock/messages';

/**
 * Real-time client for the custom relay in server/. Persistence is Supabase;
 * this only fans out events to other members of a conversation. When
 * EXPO_PUBLIC_SOCKET_URL is unset the client is a no-op and the app falls
 * back to polling in lib/messages.tsx.
 */

export interface ReactionEvent {
  conversationId: string;
  messageId: string;
  userId: string;
  emoji: string;
  added: boolean;
}

export interface DeletedEvent {
  conversationId: string;
  messageId: string;
}

export interface TypingEvent {
  conversationId: string;
  userId: string;
  displayName: string;
}

interface Events {
  message: (message: Message) => void;
  reaction: (event: ReactionEvent) => void;
  'message:deleted': (event: DeletedEvent) => void;
  typing: (event: TypingEvent) => void;
  connected: (connected: boolean) => void;
}

const url = process.env.EXPO_PUBLIC_SOCKET_URL;

class RealtimeClient {
  private socket: Socket | null = null;
  private listeners: { [K in keyof Events]: Set<Events[K]> } = {
    message: new Set(),
    reaction: new Set(),
    'message:deleted': new Set(),
    typing: new Set(),
    connected: new Set(),
  };
  private joined = new Set<string>();

  readonly enabled = Boolean(url);

  get connected(): boolean {
    return this.socket?.connected ?? false;
  }

  /** `token` is the Supabase access token; the relay verifies it when configured with the JWT secret. */
  connect(userId: string, token: string | null): void {
    if (!url || this.socket) return;
    this.socket = io(url, { auth: { userId, token: token ?? undefined }, transports: ['websocket'], reconnectionDelayMax: 5_000 });
    this.socket.on('connect', () => {
      if (this.joined.size > 0) this.socket?.emit('join', [...this.joined]);
      this.emitLocal('connected', true);
    });
    this.socket.on('disconnect', () => this.emitLocal('connected', false));
    this.socket.on('message', (m: Message) => this.emitLocal('message', m));
    this.socket.on('reaction', (e: ReactionEvent) => this.emitLocal('reaction', e));
    this.socket.on('message:deleted', (e: DeletedEvent) => this.emitLocal('message:deleted', e));
    this.socket.on('typing', (e: TypingEvent) => this.emitLocal('typing', e));
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }

  join(conversationIds: string[]): void {
    for (const id of conversationIds) this.joined.add(id);
    if (this.socket?.connected) this.socket.emit('join', conversationIds);
  }

  sendMessage(message: Message): void {
    this.socket?.emit('message', message);
  }

  sendReaction(event: ReactionEvent): void {
    this.socket?.emit('reaction', event);
  }

  sendDeleted(event: DeletedEvent): void {
    this.socket?.emit('message:deleted', event);
  }

  sendTyping(conversationId: string, displayName: string): void {
    this.socket?.emit('typing', { conversationId, displayName });
  }

  on<K extends keyof Events>(event: K, listener: Events[K]): () => void {
    const set = this.listeners[event] as Set<Events[K]>;
    set.add(listener);
    return () => set.delete(listener);
  }

  private emitLocal<K extends keyof Events>(event: K, payload: Parameters<Events[K]>[0]): void {
    for (const listener of this.listeners[event] as Set<(p: typeof payload) => void>) listener(payload);
  }
}

export const realtime = new RealtimeClient();
