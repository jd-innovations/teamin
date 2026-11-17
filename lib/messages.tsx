import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  MOCK_CONVERSATIONS,
  MOCK_MESSAGES,
  MOCK_REACTIONS,
  type Conversation,
  type Message,
  type Reaction,
} from '@/lib/mock/messages';
import { useSafety } from '@/lib/safety';
import { useSession, type SessionUser } from '@/lib/session';
import { realtime } from '@/lib/socket';
import { supabase } from '@/lib/supabase';

export type { Conversation, Message, Reaction };

/**
 * Messaging data layer.
 *
 * Persistence: Supabase (or the mock). Real-time: the socket relay when
 * configured; otherwise a light poll of the open conversation. Both paths
 * feed the same cache so screens never know which is active.
 */

export const REACTION_CHOICES = ['👍', '🙌', '❤️', '😂', '👀'] as const;

interface MessagesRepository {
  loadConversations(user: SessionUser): Promise<Conversation[]>;
  loadMessages(conversationId: string): Promise<{ messages: Message[]; reactions: Reaction[] }>;
  send(conversationId: string, body: string, user: SessionUser): Promise<Message>;
  toggleReaction(messageId: string, emoji: string, user: SessionUser, add: boolean): Promise<void>;
  deleteMessage(messageId: string, user: SessionUser): Promise<void>;
  report(messageId: string, reason: string, user: SessionUser): Promise<void>;
  markRead(conversationId: string, user: SessionUser): Promise<void>;
  openDirect(otherUserId: string, user: SessionUser): Promise<string>;
}

// ---------------------------------------------------------------------------
// Mock repository
// ---------------------------------------------------------------------------

function createMockRepository(): MessagesRepository {
  let conversations = [...MOCK_CONVERSATIONS];
  let messages = [...MOCK_MESSAGES];
  let reactions = [...MOCK_REACTIONS];

  return {
    async loadConversations() {
      return [...conversations];
    },
    async loadMessages(conversationId) {
      const ms = messages.filter((m) => m.conversationId === conversationId);
      const ids = new Set(ms.map((m) => m.id));
      return { messages: ms, reactions: reactions.filter((r) => ids.has(r.messageId)) };
    },
    async send(conversationId, body, user) {
      const message: Message = {
        id: `m-${Date.now().toString(36)}`,
        conversationId,
        senderId: user.id,
        senderName: user.displayName,
        senderAvatarUrl: user.avatarUrl,
        body,
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };
      messages = [...messages, message];
      conversations = conversations.map((c) =>
        c.id === conversationId ? { ...c, lastMessageAt: message.createdAt, lastMessageBody: body, lastMessageSender: user.displayName } : c,
      );
      return message;
    },
    async toggleReaction(messageId, emoji, user, add) {
      reactions = reactions.filter((r) => !(r.messageId === messageId && r.userId === user.id && r.emoji === emoji));
      if (add) reactions = [...reactions, { messageId, userId: user.id, emoji }];
    },
    async deleteMessage(messageId) {
      messages = messages.map((m) => (m.id === messageId ? { ...m, body: '', deletedAt: new Date().toISOString() } : m));
    },
    async report() {
      // Mock: nothing to store.
    },
    async markRead(conversationId) {
      conversations = conversations.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c));
    },
    async openDirect(otherUserId) {
      const existing = conversations.find((c) => c.type === 'direct' && c.id === `c-d-${otherUserId}`);
      if (existing) return existing.id;
      const id = `c-d-${otherUserId}`;
      conversations = [{ id, type: 'direct', groupId: null, title: 'New conversation', lastMessageAt: null, lastMessageBody: '', lastMessageSender: '', unreadCount: 0 }, ...conversations];
      return id;
    },
  };
}

// ---------------------------------------------------------------------------
// Supabase repository
// ---------------------------------------------------------------------------

interface SummaryRow {
  id: string;
  type: 'group' | 'direct';
  group_id: string | null;
  group_name: string | null;
  last_message_at: string | null;
  last_message_body: string | null;
  last_message_sender: string | null;
  unread_count: number;
  other_member_names: string | null;
  direct_other_user_id: string | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar_url: string | null;
  body: string;
  created_at: string;
  deleted_at: string | null;
}

interface ReactionRow {
  message_id: string;
  user_id: string;
  emoji: string;
}

const toConversation = (r: SummaryRow): Conversation => ({
  id: r.id,
  type: r.type,
  groupId: r.group_id,
  title: r.type === 'group' ? (r.group_name ?? 'Group') : (r.other_member_names ?? 'Conversation'),
  lastMessageAt: r.last_message_at,
  lastMessageBody: r.last_message_body ?? '',
  lastMessageSender: r.last_message_sender ?? '',
  unreadCount: Number(r.unread_count ?? 0),
  otherUserId: r.direct_other_user_id,
});

const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  conversationId: r.conversation_id,
  senderId: r.sender_id,
  senderName: r.sender_name,
  senderAvatarUrl: r.sender_avatar_url,
  body: r.body,
  createdAt: r.created_at,
  deletedAt: r.deleted_at,
});

function createSupabaseRepository(client: NonNullable<typeof supabase>): MessagesRepository {
  return {
    async loadConversations() {
      const { data, error } = await client.from('conversation_summaries').select('*');
      if (error) throw error;
      return (data as SummaryRow[]).map(toConversation);
    },
    async loadMessages(conversationId) {
      const { data, error } = await client
        .from('message_details')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })
        .limit(200);
      if (error) throw error;
      const messages = (data as MessageRow[]).map(toMessage);
      const ids = messages.map((m) => m.id);
      if (ids.length === 0) return { messages, reactions: [] };
      const { data: rs, error: rerr } = await client.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids);
      if (rerr) throw rerr;
      return { messages, reactions: (rs as ReactionRow[]).map((r) => ({ messageId: r.message_id, userId: r.user_id, emoji: r.emoji })) };
    },
    async send(conversationId, body, user) {
      const { data, error } = await client
        .from('messages')
        .insert({ conversation_id: conversationId, sender_id: user.id, body })
        .select('id, conversation_id, sender_id, body, created_at, deleted_at')
        .single();
      if (error) throw error;
      const row = data as Omit<MessageRow, 'sender_name' | 'sender_avatar_url'>;
      return toMessage({ ...row, sender_name: user.displayName, sender_avatar_url: user.avatarUrl });
    },
    async toggleReaction(messageId, emoji, user, add) {
      if (add) {
        const { error } = await client.from('message_reactions').insert({ message_id: messageId, user_id: user.id, emoji });
        if (error && error.code !== '23505') throw error;
      } else {
        const { error } = await client.from('message_reactions').delete().match({ message_id: messageId, user_id: user.id, emoji });
        if (error) throw error;
      }
    },
    async deleteMessage(messageId) {
      const { error } = await client.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', messageId);
      if (error) throw error;
    },
    async report(messageId, reason, user) {
      const { error } = await client.from('message_reports').insert({ message_id: messageId, reporter_id: user.id, reason });
      if (error && error.code !== '23505') throw error;
    },
    async markRead(conversationId, user) {
      const { error } = await client
        .from('conversation_members')
        .update({ last_read_at: new Date().toISOString() })
        .match({ conversation_id: conversationId, user_id: user.id });
      if (error) throw error;
    },
    async openDirect(otherUserId) {
      const { data, error } = await client.rpc('get_or_create_direct_conversation', { p_other_user_id: otherUserId });
      if (error) throw error;
      return data as string;
    },
  };
}

const repository: MessagesRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface MessagesContextValue {
  conversations: Conversation[];
  isLoading: boolean;
  error: string | null;
  refreshConversations: () => Promise<void>;
  /** Internal: used by useConversation. */
  openConversation: (conversationId: string) => () => void;
  messagesById: Record<string, Message[]>;
  reactionsById: Record<string, Reaction[]>;
  loadedIds: Set<string>;
  typingById: Record<string, Record<string, number>>;
  send: (conversationId: string, body: string) => Promise<void>;
  toggleReaction: (message: Message, emoji: string) => Promise<void>;
  deleteMessage: (message: Message) => Promise<void>;
  report: (message: Message, reason: string) => Promise<void>;
  openDirect: (otherUserId: string) => Promise<string>;
  notifyTyping: (conversationId: string) => void;
  realtimeConnected: boolean;
}

const MessagesContext = createContext<MessagesContextValue | null>(null);

const POLL_MS = 4_000;

export function MessagesProvider({ children }: { children: React.ReactNode }) {
  const { user, accessToken } = useSession();
  const { blockedIds } = useSafety();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messagesById, setMessagesById] = useState<Record<string, Message[]>>({});
  const [reactionsById, setReactionsById] = useState<Record<string, Reaction[]>>({});
  const [loadedIds, setLoadedIds] = useState<Set<string>>(new Set());
  const [typingById, setTypingById] = useState<Record<string, Record<string, number>>>({});
  const [realtimeConnected, setRealtimeConnected] = useState(realtime.connected);
  const typingTimers = useRef<Record<string, number>>({});

  const refreshConversations = useCallback(async () => {
    setError(null);
    try {
      const list = await repository.loadConversations(user);
      list.sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
      setConversations(list);
      realtime.join(list.map((c) => c.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load conversations.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const loadConversation = useCallback(async (conversationId: string) => {
    const { messages, reactions } = await repository.loadMessages(conversationId);
    setMessagesById((prev) => ({ ...prev, [conversationId]: messages }));
    setReactionsById((prev) => ({ ...prev, [conversationId]: reactions }));
    setLoadedIds((prev) => new Set(prev).add(conversationId));
  }, []);

  const applyIncoming = useCallback((message: Message) => {
    // Live relay messages skip the database views, so drop blocked senders here.
    if (blockedIds.has(message.senderId)) return;
    setMessagesById((prev) => {
      const list = prev[message.conversationId] ?? [];
      if (list.some((m) => m.id === message.id)) return prev;
      return { ...prev, [message.conversationId]: [...list, message] };
    });
    setConversations((prev) =>
      prev
        .map((c) =>
          c.id === message.conversationId
            ? {
                ...c,
                lastMessageAt: message.createdAt,
                lastMessageBody: message.body,
                lastMessageSender: message.senderName,
                unreadCount: message.senderId === user.id ? c.unreadCount : c.unreadCount + 1,
              }
            : c,
        )
        .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '')),
    );
  }, [user.id, blockedIds]);

  // Connect the relay and subscribe to its events.
  useEffect(() => {
    if (!user.id) return;
    realtime.connect(user.id, accessToken);
    const offs = [
      realtime.on('connected', setRealtimeConnected),
      realtime.on('message', applyIncoming),
      realtime.on('reaction', (e) => {
        setReactionsById((prev) => {
          const list = (prev[e.conversationId] ?? []).filter((r) => !(r.messageId === e.messageId && r.userId === e.userId && r.emoji === e.emoji));
          return { ...prev, [e.conversationId]: e.added ? [...list, { messageId: e.messageId, userId: e.userId, emoji: e.emoji }] : list };
        });
      }),
      realtime.on('message:deleted', (e) => {
        setMessagesById((prev) => ({
          ...prev,
          [e.conversationId]: (prev[e.conversationId] ?? []).map((m) => (m.id === e.messageId ? { ...m, body: '', deletedAt: new Date().toISOString() } : m)),
        }));
      }),
      realtime.on('typing', (e) => {
        if (e.userId === user.id) return;
        setTypingById((prev) => ({ ...prev, [e.conversationId]: { ...(prev[e.conversationId] ?? {}), [e.displayName]: Date.now() } }));
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      realtime.disconnect();
    };
  }, [user.id, accessToken, applyIncoming]);

  // Blocking or unblocking changes what the views return: refetch the inbox and open chats.
  const loadedRef = useRef(loadedIds);
  loadedRef.current = loadedIds;
  const firstBlockSync = useRef(true);
  useEffect(() => {
    if (firstBlockSync.current) {
      firstBlockSync.current = false;
      return;
    }
    void refreshConversations();
    loadedRef.current.forEach((cid) => void loadConversation(cid));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedIds]);

  useEffect(() => {
    void refreshConversations();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshConversations();
    });
    return () => sub.remove();
  }, [refreshConversations]);

  // Expire typing indicators.
  useEffect(() => {
    const t = setInterval(() => {
      setTypingById((prev) => {
        const now = Date.now();
        const next: typeof prev = {};
        for (const [cid, users] of Object.entries(prev)) {
          const alive = Object.fromEntries(Object.entries(users).filter(([, at]) => now - at < 4_000));
          if (Object.keys(alive).length > 0) next[cid] = alive;
        }
        return next;
      });
    }, 1_000);
    return () => clearInterval(t);
  }, []);

  /** Called by useConversation when a chat opens: load, mark read, and poll if no relay. */
  const openConversation = useCallback(
    (conversationId: string) => {
      void loadConversation(conversationId);
      void repository.markRead(conversationId, user).then(() =>
        setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))),
      );
      if (realtime.enabled) return () => undefined;
      const t = setInterval(() => void loadConversation(conversationId), POLL_MS);
      return () => clearInterval(t);
    },
    [loadConversation, user],
  );

  const send = useCallback(
    async (conversationId: string, body: string) => {
      const message = await repository.send(conversationId, body.trim(), user);
      applyIncoming(message);
      realtime.sendMessage(message);
    },
    [user, applyIncoming],
  );

  const toggleReaction = useCallback(
    async (message: Message, emoji: string) => {
      const current = reactionsById[message.conversationId] ?? [];
      const has = current.some((r) => r.messageId === message.id && r.userId === user.id && r.emoji === emoji);
      const add = !has;
      setReactionsById((prev) => {
        const list = (prev[message.conversationId] ?? []).filter((r) => !(r.messageId === message.id && r.userId === user.id && r.emoji === emoji));
        return { ...prev, [message.conversationId]: add ? [...list, { messageId: message.id, userId: user.id, emoji }] : list };
      });
      await repository.toggleReaction(message.id, emoji, user, add);
      realtime.sendReaction({ conversationId: message.conversationId, messageId: message.id, userId: user.id, emoji, added: add });
    },
    [reactionsById, user],
  );

  const deleteMessage = useCallback(
    async (message: Message) => {
      await repository.deleteMessage(message.id, user);
      const deletedAt = new Date().toISOString();
      setMessagesById((prev) => ({
        ...prev,
        [message.conversationId]: (prev[message.conversationId] ?? []).map((m) => (m.id === message.id ? { ...m, body: '', deletedAt } : m)),
      }));
      realtime.sendDeleted({ conversationId: message.conversationId, messageId: message.id });
    },
    [user],
  );

  const report = useCallback(async (message: Message, reason: string) => repository.report(message.id, reason, user), [user]);

  const openDirect = useCallback(
    async (otherUserId: string) => {
      const id = await repository.openDirect(otherUserId, user);
      await refreshConversations();
      return id;
    },
    [user, refreshConversations],
  );

  const notifyTyping = useCallback(
    (conversationId: string) => {
      const last = typingTimers.current[conversationId] ?? 0;
      if (Date.now() - last < 2_000) return;
      typingTimers.current[conversationId] = Date.now();
      realtime.sendTyping(conversationId, user.displayName);
    },
    [user.displayName],
  );

  const value = useMemo<MessagesContextValue>(
    () => ({
      conversations,
      isLoading,
      error,
      refreshConversations,
      openConversation,
      messagesById,
      reactionsById,
      loadedIds,
      typingById,
      send,
      toggleReaction,
      deleteMessage,
      report,
      openDirect,
      notifyTyping,
      realtimeConnected,
    }),
    [conversations, isLoading, error, refreshConversations, openConversation, messagesById, reactionsById, loadedIds, typingById, send, toggleReaction, deleteMessage, report, openDirect, notifyTyping, realtimeConnected],
  );

  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>;
}

export function useMessages(): MessagesContextValue {
  const ctx = useContext(MessagesContext);
  if (!ctx) throw new Error('useMessages must be used within MessagesProvider');
  return ctx;
}

/** Messages + reactions for one conversation, loaded on open and kept live. */
export function useConversation(conversationId: string): {
  messages: Message[];
  reactions: Reaction[];
  isLoading: boolean;
  typing: string[];
} {
  const { openConversation, messagesById, reactionsById, loadedIds, typingById } = useMessages();
  const { blockedIds } = useSafety();

  useEffect(() => openConversation(conversationId), [openConversation, conversationId]);

  // The database already hides blocked senders; this also covers the mock and the moment between a block and the refetch.
  const messages = useMemo(
    () => (messagesById[conversationId] ?? []).filter((m) => !blockedIds.has(m.senderId)),
    [messagesById, conversationId, blockedIds],
  );

  return {
    messages,
    reactions: reactionsById[conversationId] ?? [],
    isLoading: !loadedIds.has(conversationId),
    typing: Object.keys(typingById[conversationId] ?? {}),
  };
}
