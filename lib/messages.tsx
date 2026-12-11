import type { RealtimeChannel } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  MOCK_CONVERSATIONS,
  MOCK_MESSAGES,
  MOCK_REACTIONS,
  type Conversation,
  type Message,
  type MessageKind,
  type Offer,
  type Reaction,
  type SpotMeta,
} from '@/lib/mock/messages';
import { preparePhoto } from '@/lib/chatPhoto';
import { imageTransform, UPLOAD_CACHE_SECONDS } from '@/lib/imageSize';
import { useSafety } from '@/lib/safety';
import { useSession, type SessionUser } from '@/lib/session';
import { emitUserEvent } from '@/lib/userEvents';
import { supabase } from '@/lib/supabase';
import { OBJECTIONABLE_CHAT_TEXT, isObjectionableError, moderationErrorText } from '@/lib/moderation';
import { reportReason, type ReportInput } from '@/lib/reports';

export type { Conversation, Message, MessageKind, Offer, Reaction, SpotMeta };

/**
 * Messaging data layer.
 *
 * Persistence: Supabase (or the in-memory mock). Real-time: Supabase Realtime
 * Broadcast on private channels (docs/messaging-design.md). Database triggers
 * publish to `conversation:{id}` (messages, deletions, reactions, read markers)
 * and `user:{id}` (inbox refresh); clients only broadcast typing. If a channel
 * cannot connect, the open conversation falls back to a light poll.
 *
 * Sends are optimistic: the message appears at once as "sending" and is
 * matched to the stored row by its client id; failures can be retried with the
 * same client id, so a retry never creates a duplicate.
 */

/** Must match the check constraint on announcement_reactions.emoji. */
export const REACTION_CHOICES = ['👍', '❤️', '😂', '🙌', '🔥', '👀'] as const;

const PAGE = 50;
const POLL_MS = 5_000;
const TYPING_EVERY_MS = 3_000;
const TYPING_SHOW_MS = 5_000;
const VIEWING_EVERY_MS = 30_000;

interface Page {
  messages: Message[];
  reactions: Reaction[];
  hasMore: boolean;
}

/** What a person can send: text, a photo (already uploaded) or a meet-up spot. */
interface Draft {
  kind: 'text' | 'image' | 'spot';
  body: string;
  meta: Record<string, unknown>;
}

interface MessagesRepository {
  loadConversations(user: SessionUser): Promise<Conversation[]>;
  /** Newest page (or the page before `before`), returned oldest first. */
  loadMessages(conversationId: string, before?: string): Promise<Page>;
  loadReadMarkers(conversationId: string): Promise<Record<string, string>>;
  send(conversationId: string, draft: Draft, user: SessionUser, clientId: string): Promise<Message>;
  /** Uploads a picked photo into the chat's private folder; returns its storage path. */
  uploadPhoto(conversationId: string, uri: string, width: number, height: number): Promise<{ path: string; width: number; height: number }>;
  /** Short-lived URL for a chat photo (members only). */
  photoUrl(path: string, size?: 'large' | 'zoom'): Promise<string>;
  setState(conversationId: string, state: { muted?: boolean; archived?: boolean }): Promise<void>;
  /** Opens (or returns) the caller's chat with the seller about a listing. */
  openListing(listingId: string, user: SessionUser): Promise<string>;
  loadOffers(conversationId: string): Promise<Offer[]>;
  makeOffer(conversationId: string, amountCents: number): Promise<void>;
  respondToOffer(offerId: string, action: 'accept' | 'decline' | 'counter' | 'withdraw', amountCents?: number): Promise<void>;
  toggleReaction(messageId: string, emoji: string, user: SessionUser, add: boolean): Promise<void>;
  deleteMessage(messageId: string, user: SessionUser): Promise<void>;
  report(messageId: string, input: ReportInput, user: SessionUser): Promise<void>;
  markRead(conversationId: string, user: SessionUser): Promise<string | null>;
  setViewing(conversationId: string, viewing: boolean): Promise<void>;
  openDirect(otherUserId: string, user: SessionUser): Promise<string>;
}

/** A send failure in user words. */
export function sendErrorText(e: unknown): string {
  if (isObjectionableError(e)) return OBJECTIONABLE_CHAT_TEXT;
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const code = (e as { code?: string } | null)?.code;
  if (code === '54000') return 'Too many messages. Wait a minute.';
  if (code === '42501') return "You can't message this person.";
  return 'Not delivered';
}

/** An offer failure in user words. */
export function offerErrorText(e: unknown): string {
  const err = e as { code?: string; message?: string } | null;
  const msg = err?.message ?? '';
  if (err?.code === '23505' || msg.includes('offer_pending')) return 'There is already an open offer in this chat.';
  if (msg.includes('listing_unavailable')) return 'This listing is no longer available.';
  if (msg.includes('offer_closed')) return 'This offer was already answered.';
  if (err?.code === '54000') return 'Too many offers today. Try again tomorrow.';
  if (msg.includes('invalid_amount')) return 'Enter an amount between $0.01 and $1,000,000.';
  if (err?.code === '42501') return "You can't do that in this chat.";
  return 'Something went wrong. Try again.';
}

const newClientId = (): string =>
  typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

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
    async loadMessages(conversationId, before) {
      const all = messages.filter((m) => m.conversationId === conversationId && (!before || m.createdAt < before));
      const page = all.slice(-PAGE);
      const ids = new Set(page.map((m) => m.id));
      return { messages: page, reactions: reactions.filter((r) => ids.has(r.messageId)), hasMore: all.length > PAGE };
    },
    async loadReadMarkers() {
      return {};
    },
    async send(conversationId, draft, user, clientId) {
      const body =
        draft.kind === 'image' ? 'Photo' : draft.kind === 'spot' ? `Meet-up spot: ${String((draft.meta as { name?: string }).name ?? '')}` : draft.body;
      const message: Message = {
        id: `m-${Date.now().toString(36)}`,
        conversationId,
        senderId: user.id,
        senderName: user.displayName,
        senderAvatarUrl: user.avatarUrl,
        body,
        createdAt: new Date().toISOString(),
        deletedAt: null,
        clientId,
        kind: draft.kind,
        meta: draft.meta,
      };
      messages = [...messages, message];
      conversations = conversations.map((c) =>
        c.id === conversationId ? { ...c, lastMessageAt: message.createdAt, lastMessageBody: body, lastMessageSender: user.displayName } : c,
      );
      return message;
    },
    async uploadPhoto(_conversationId, uri, width, height) {
      // Mock: keep the local file; there is no storage.
      return { path: uri, width, height };
    },
    async photoUrl(path) {
      return path;
    },
    async openListing(listingId) {
      const id = `c-l-${listingId}`;
      if (!conversations.some((c) => c.id === id)) {
        conversations = [
          { id, type: 'direct', groupId: null, title: 'Seller', lastMessageAt: null, lastMessageBody: '', lastMessageSender: '', unreadCount: 0, listing: null },
          ...conversations,
        ];
      }
      return id;
    },
    async loadOffers() {
      // Mock: offers need the database.
      return [];
    },
    async makeOffer() {
      throw new Error('Offers need a Supabase project.');
    },
    async respondToOffer() {
      throw new Error('Offers need a Supabase project.');
    },
    async setState(conversationId, state) {
      conversations = conversations.map((c) =>
        c.id === conversationId
          ? { ...c, muted: state.muted ?? c.muted, archivedAt: state.archived === undefined ? c.archivedAt : state.archived ? new Date().toISOString() : null }
          : c,
      );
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
      return new Date().toISOString();
    },
    async setViewing() {
      // Mock: no push to suppress.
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
  last_message_sender_id: string | null;
  last_message_kind: MessageKind | null;
  muted: boolean | null;
  archived_at: string | null;
  buyer_id: string | null;
  listing: {
    id: string;
    title: string;
    status: 'active' | 'pending' | 'sold' | 'expired' | 'removed';
    price_cents: number;
    cover_path: string | null;
    seller_id: string;
    sold_to_buyer?: boolean;
    kind?: 'gear' | 'lesson';
    price_unit?: 'session' | 'hour' | 'package' | 'free' | null;
    lesson_sessions?: number | null;
  } | null;
}

interface OfferRow {
  id: string;
  conversation_id: string;
  listing_id: string;
  buyer_id: string;
  seller_id: string;
  created_by: string;
  parent_id: string | null;
  amount_cents: number;
  status: Offer['status'];
  created_at: string;
  responded_at: string | null;
}

const toOffer = (r: OfferRow): Offer => ({
  id: r.id,
  conversationId: r.conversation_id,
  listingId: r.listing_id,
  buyerId: r.buyer_id,
  sellerId: r.seller_id,
  createdBy: r.created_by,
  parentId: r.parent_id,
  amountCents: r.amount_cents,
  status: r.status,
  createdAt: r.created_at,
  respondedAt: r.responded_at,
});

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar_url: string | null;
  body: string;
  created_at: string;
  deleted_at: string | null;
  client_id: string | null;
  kind: MessageKind | null;
  meta: Record<string, unknown> | null;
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
  lastMessageSenderId: r.last_message_sender_id,
  lastMessageKind: r.last_message_kind,
  muted: Boolean(r.muted),
  archivedAt: r.archived_at,
  buyerId: r.buyer_id,
  listing: r.listing
    ? {
        id: r.listing.id,
        title: r.listing.title,
        status: r.listing.status,
        priceCents: r.listing.price_cents,
        coverPath: r.listing.cover_path,
        sellerId: r.listing.seller_id,
        soldToBuyer: Boolean(r.listing.sold_to_buyer),
        kind: r.listing.kind ?? 'gear',
        priceUnit: r.listing.price_unit ?? null,
        lessonSessions: r.listing.lesson_sessions ?? null,
      }
    : null,
});

const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  conversationId: r.conversation_id,
  senderId: r.sender_id,
  senderName: r.sender_name,
  senderAvatarUrl: r.sender_avatar_url,
  body: r.deleted_at ? '' : r.body,
  createdAt: r.created_at,
  deletedAt: r.deleted_at,
  clientId: r.client_id,
  kind: r.kind ?? 'text',
  meta: r.deleted_at ? {} : (r.meta ?? {}),
});

function createSupabaseRepository(client: NonNullable<typeof supabase>): MessagesRepository {
  return {
    async loadConversations() {
      const { data, error } = await client.from('conversation_summaries').select('*');
      if (error) throw error;
      return (data as SummaryRow[]).map(toConversation);
    },
    async loadMessages(conversationId, before) {
      let query = client.from('message_details').select('*').eq('conversation_id', conversationId);
      if (before) query = query.lt('created_at', before);
      const { data, error } = await query.order('created_at', { ascending: false }).limit(PAGE);
      if (error) throw error;
      const messages = (data as MessageRow[]).map(toMessage).reverse();
      const ids = messages.map((m) => m.id);
      if (ids.length === 0) return { messages, reactions: [], hasMore: false };
      const { data: rs, error: rerr } = await client.from('message_reactions').select('message_id,user_id,emoji').in('message_id', ids);
      if (rerr) throw rerr;
      return {
        messages,
        reactions: (rs as ReactionRow[]).map((r) => ({ messageId: r.message_id, userId: r.user_id, emoji: r.emoji })),
        hasMore: messages.length === PAGE,
      };
    },
    async loadReadMarkers(conversationId) {
      const { data, error } = await client.from('conversation_members').select('user_id, last_read_at').eq('conversation_id', conversationId);
      if (error) throw error;
      return Object.fromEntries((data as { user_id: string; last_read_at: string }[]).map((r) => [r.user_id, r.last_read_at]));
    },
    async send(conversationId, draft, user, clientId) {
      const { data, error } = await client
        .from('messages')
        .insert({ conversation_id: conversationId, sender_id: user.id, body: draft.body || draft.kind, client_id: clientId, kind: draft.kind, meta: draft.meta })
        .select('id, conversation_id, sender_id, body, created_at, deleted_at, client_id, kind, meta')
        .single();
      if (error) {
        // Already stored by an earlier attempt whose reply was lost: fetch that row instead.
        if (error.code === '23505') {
          const { data: existing, error: lookupError } = await client
            .from('message_details')
            .select('*')
            .eq('sender_id', user.id)
            .eq('client_id', clientId)
            .single();
          if (lookupError) throw lookupError;
          return toMessage(existing as MessageRow);
        }
        throw error;
      }
      const row = data as Omit<MessageRow, 'sender_name' | 'sender_avatar_url'>;
      return toMessage({ ...row, sender_name: user.displayName, sender_avatar_url: user.avatarUrl });
    },
    async uploadPhoto(conversationId, uri, width, height) {
      const photo = await preparePhoto(uri, width, height);
      const path = `${conversationId}/${newClientId()}.${photo.ext}`;
      const { error } = await client.storage.from('chat-images').upload(path, photo.body, { contentType: photo.contentType, upsert: false, cacheControl: UPLOAD_CACHE_SECONDS });
      if (error) throw error;
      return { path, width: photo.width, height: photo.height };
    },
    async photoUrl(path, size = 'large') {
      // Resized copy (lib/imageSize.ts): 'large' for the bubble, 'zoom' for the full-screen viewer.
      const { data, error } = await client.storage
        .from('chat-images')
        .createSignedUrl(path, 60 * 60, { transform: imageTransform(size) });
      if (error) throw error;
      return data.signedUrl;
    },
    async openListing(listingId) {
      const { data, error } = await client.rpc('get_or_create_listing_conversation', { p_listing_id: listingId });
      if (error) throw error;
      return data as string;
    },
    async loadOffers(conversationId) {
      const { data, error } = await client.from('offers').select('*').eq('conversation_id', conversationId).order('created_at');
      if (error) throw error;
      return (data as OfferRow[]).map(toOffer);
    },
    async makeOffer(conversationId, amountCents) {
      const { error } = await client.rpc('make_offer', { p_conversation_id: conversationId, p_amount_cents: amountCents });
      if (error) throw error;
    },
    async respondToOffer(offerId, action, amountCents) {
      const { error } = await client.rpc('respond_to_offer', { p_offer_id: offerId, p_action: action, p_amount_cents: amountCents ?? null });
      if (error) throw error;
    },
    async setState(conversationId, state) {
      const { error } = await client.rpc('set_conversation_state', {
        p_conversation_id: conversationId,
        p_muted: state.muted ?? null,
        p_archived: state.archived ?? null,
      });
      if (error) throw error;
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
    async report(messageId, input, user) {
      const { error } = await client
        .from('message_reports')
        .insert({ message_id: messageId, reporter_id: user.id, category: input.category, reason: reportReason(input) });
      if (error && error.code !== '23505') throw error;
    },
    async markRead(conversationId) {
      const { data, error } = await client.rpc('mark_conversation_read', { p_conversation_id: conversationId });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
    async setViewing(conversationId, viewing) {
      const { error } = await client.rpc('set_conversation_viewing', { p_conversation_id: conversationId, p_viewing: viewing });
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
// Cache helpers
// ---------------------------------------------------------------------------

const byTime = (a: Message, b: Message) => a.createdAt.localeCompare(b.createdAt);

/** Merge by id, replacing optimistic copies by client id. Stored rows sort by time; pending ones stay last. */
function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const result = [...current];
  for (const m of incoming) {
    const byId = result.findIndex((x) => x.id === m.id);
    if (byId >= 0) {
      result[byId] = { ...result[byId], ...m, status: undefined, error: undefined };
      continue;
    }
    const byClient = m.clientId ? result.findIndex((x) => x.clientId === m.clientId) : -1;
    if (byClient >= 0) result[byClient] = { ...m, status: undefined, error: undefined };
    else result.push(m);
  }
  const stored = result.filter((m) => !m.status).sort(byTime);
  const pending = result.filter((m) => m.status);
  return [...stored, ...pending];
}

function upsertReaction(list: Reaction[], r: Reaction, added: boolean): Reaction[] {
  const rest = list.filter((x) => !(x.messageId === r.messageId && x.userId === r.userId && x.emoji === r.emoji));
  return added ? [...rest, r] : rest;
}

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
  readMarkersById: Record<string, Record<string, string>>;
  hasMoreById: Record<string, boolean>;
  loadingOlderIds: Set<string>;
  loadedIds: Set<string>;
  typingById: Record<string, Record<string, { name: string; at: number }>>;
  send: (conversationId: string, body: string) => void;
  sendPhoto: (conversationId: string, photo: { uri: string; width: number; height: number }) => void;
  sendSpot: (conversationId: string, spot: SpotMeta) => void;
  retry: (message: Message) => void;
  setConversationState: (conversationId: string, state: { muted?: boolean; archived?: boolean }) => Promise<void>;
  /** Unread messages outside muted and archived chats (header badge). */
  unreadTotal: number;
  /** Signed URL for a chat photo path. */
  photoUrl: (path: string, size?: 'large' | 'zoom') => Promise<string>;
  offersById: Record<string, Offer[]>;
  openListingChat: (listingId: string) => Promise<string>;
  makeOffer: (conversationId: string, amountCents: number) => Promise<void>;
  respondToOffer: (offer: Offer, action: 'accept' | 'decline' | 'counter' | 'withdraw', amountCents?: number) => Promise<void>;
  loadOlder: (conversationId: string) => Promise<void>;
  toggleReaction: (message: Message, emoji: string) => Promise<void>;
  deleteMessage: (message: Message) => Promise<void>;
  report: (message: Message, input: ReportInput) => Promise<void>;
  openDirect: (otherUserId: string) => Promise<string>;
  notifyTyping: (conversationId: string) => void;
  setViewing: (conversationId: string, viewing: boolean) => void;
  /** False while the open conversation's live channel is down (it polls meanwhile). */
  realtimeConnected: boolean;
}

const MessagesContext = createContext<MessagesContextValue | null>(null);

interface IncomingRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar_url: string | null;
  body: string;
  created_at: string;
  client_id: string | null;
  kind: MessageKind | null;
  meta: Record<string, unknown> | null;
}

export function MessagesProvider({ children }: { children: React.ReactNode }) {
  const { user, isSignedIn } = useSession();
  const { blockedIds } = useSafety();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messagesById, setMessagesById] = useState<Record<string, Message[]>>({});
  const [reactionsById, setReactionsById] = useState<Record<string, Reaction[]>>({});
  const [readMarkersById, setReadMarkersById] = useState<Record<string, Record<string, string>>>({});
  const [hasMoreById, setHasMoreById] = useState<Record<string, boolean>>({});
  const [loadingOlderIds, setLoadingOlderIds] = useState<Set<string>>(new Set());
  const [loadedIds, setLoadedIds] = useState<Set<string>>(new Set());
  const [typingById, setTypingById] = useState<Record<string, Record<string, { name: string; at: number }>>>({});
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const [offersById, setOffersById] = useState<Record<string, Offer[]>>({});

  const channels = useRef<Record<string, RealtimeChannel>>({});
  const lastTypingSent = useRef<Record<string, number>>({});
  const blockedRef = useRef(blockedIds);
  blockedRef.current = blockedIds;
  const messagesRef = useRef(messagesById);
  messagesRef.current = messagesById;

  const refreshConversations = useCallback(async () => {
    setError(null);
    try {
      const list = await repository.loadConversations(user);
      list.sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
      setConversations(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load conversations.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const loadConversation = useCallback(async (conversationId: string) => {
    const [page, markers] = await Promise.all([repository.loadMessages(conversationId), repository.loadReadMarkers(conversationId).catch(() => ({}))]);
    setMessagesById((prev) => ({ ...prev, [conversationId]: mergeMessages(prev[conversationId] ?? [], page.messages) }));
    setReactionsById((prev) => {
      const ids = new Set(page.messages.map((m) => m.id));
      const kept = (prev[conversationId] ?? []).filter((r) => !ids.has(r.messageId));
      return { ...prev, [conversationId]: [...kept, ...page.reactions] };
    });
    setHasMoreById((prev) => (conversationId in prev ? prev : { ...prev, [conversationId]: page.hasMore }));
    setReadMarkersById((prev) => ({ ...prev, [conversationId]: markers }));
    setLoadedIds((prev) => new Set(prev).add(conversationId));
  }, []);

  const loadOffers = useCallback(async (conversationId: string) => {
    const offers = await repository.loadOffers(conversationId);
    setOffersById((prev) => ({ ...prev, [conversationId]: offers }));
  }, []);

  const markRead = useCallback(
    (conversationId: string) => {
      void repository
        .markRead(conversationId, user)
        .then(() => setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))))
        .catch(() => undefined);
    },
    [user],
  );

  // Inbox topic: any message in any of my chats refreshes the list and badge.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!supabase || !isSignedIn || !user.id) return;
    const client = supabase;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    void (async () => {
      await client.realtime.setAuth();
      if (cancelled) return;
      channel = client
        .channel(`user:${user.id}`, { config: { private: true } })
        .on('broadcast', { event: 'inbox' }, () => {
          if (refreshTimer.current) clearTimeout(refreshTimer.current);
          refreshTimer.current = setTimeout(() => void refreshConversations(), 300);
        })
        // New Activity row (docs/activity-design.md); lib/activity refreshes the bell.
        .on('broadcast', { event: 'activity' }, () => emitUserEvent('activity'))
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [user.id, isSignedIn, refreshConversations]);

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
        let changed = false;
        const next: typeof prev = {};
        for (const [cid, users] of Object.entries(prev)) {
          const alive = Object.fromEntries(Object.entries(users).filter(([, v]) => now - v.at < TYPING_SHOW_MS));
          if (Object.keys(alive).length !== Object.keys(users).length) changed = true;
          if (Object.keys(alive).length > 0) next[cid] = alive;
        }
        return changed ? next : prev;
      });
    }, 1_000);
    return () => clearInterval(t);
  }, []);

  /** Called by useConversation when a chat opens: load, mark read, join its live channel (or poll). */
  const openConversation = useCallback(
    (conversationId: string) => {
      void loadConversation(conversationId).catch(() => undefined);
      void loadOffers(conversationId).catch(() => undefined);
      markRead(conversationId);
      if (!supabase) return () => undefined;
      const client = supabase;

      let poll: ReturnType<typeof setInterval> | null = null;
      const startPolling = () => {
        setRealtimeConnected(false);
        if (!poll) poll = setInterval(() => void loadConversation(conversationId).catch(() => undefined), POLL_MS);
      };
      const stopPolling = () => {
        setRealtimeConnected(true);
        if (poll) clearInterval(poll);
        poll = null;
      };

      let channel: RealtimeChannel | null = null;
      let cancelled = false;
      void (async () => {
        await client.realtime.setAuth();
        if (cancelled) return;
        channel = client
          .channel(`conversation:${conversationId}`, { config: { private: true, broadcast: { self: false } } })
          .on('broadcast', { event: 'message' }, ({ payload }) => {
            const r = payload as IncomingRow;
            if (blockedRef.current.has(r.sender_id)) return;
            const message = toMessage({ ...r, deleted_at: null });
            setMessagesById((prev) => ({ ...prev, [conversationId]: mergeMessages(prev[conversationId] ?? [], [message]) }));
            if (r.sender_id !== user.id) markRead(conversationId);
            // Offer and listing-status lines change offer state: re-read it (RLS-scoped table).
            if (r.kind === 'offer_event' || r.kind === 'system') void loadOffers(conversationId).catch(() => undefined);
          })
          .on('broadcast', { event: 'message_deleted' }, ({ payload }) => {
            const { id } = payload as { id: string };
            setMessagesById((prev) => ({
              ...prev,
              [conversationId]: (prev[conversationId] ?? []).map((m) => (m.id === id ? { ...m, body: '', deletedAt: new Date().toISOString() } : m)),
            }));
          })
          .on('broadcast', { event: 'reaction' }, ({ payload }) => {
            const e = payload as { message_id: string; user_id: string; emoji: string; added: boolean };
            setReactionsById((prev) => ({
              ...prev,
              [conversationId]: upsertReaction(prev[conversationId] ?? [], { messageId: e.message_id, userId: e.user_id, emoji: e.emoji }, e.added),
            }));
          })
          .on('broadcast', { event: 'read' }, ({ payload }) => {
            const e = payload as { user_id: string; last_read_at: string };
            setReadMarkersById((prev) => ({ ...prev, [conversationId]: { ...(prev[conversationId] ?? {}), [e.user_id]: e.last_read_at } }));
          })
          .on('broadcast', { event: 'typing' }, ({ payload }) => {
            const e = payload as { user_id?: string; name?: string };
            if (!e.user_id || e.user_id === user.id || blockedRef.current.has(e.user_id)) return;
            const name = typeof e.name === 'string' ? e.name.slice(0, 60) : 'Someone';
            setTypingById((prev) => ({ ...prev, [conversationId]: { ...(prev[conversationId] ?? {}), [e.user_id!]: { name, at: Date.now() } } }));
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              stopPolling();
              // Catch up on anything sent while the channel was connecting.
              void loadConversation(conversationId).catch(() => undefined);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              if (!cancelled) startPolling();
            }
          });
        channels.current[conversationId] = channel;
      })();

      return () => {
        cancelled = true;
        stopPolling();
        delete channels.current[conversationId];
        if (channel) void client.removeChannel(channel);
      };
    },
    [loadConversation, loadOffers, markRead, user.id],
  );

  /**
   * Stores a pending message. Photos upload first (once: a retry after a failed insert reuses the
   * uploaded path). The optimistic copy is matched to the stored row by client id.
   */
  const deliver = useCallback(
    async (conversationId: string, clientId: string) => {
      const pending = messagesRef.current[conversationId]?.find((m) => m.clientId === clientId);
      if (!pending) return;
      const markFailed = (e: unknown) =>
        setMessagesById((prev) => ({
          ...prev,
          [conversationId]: (prev[conversationId] ?? []).map((m) => (m.clientId === clientId ? { ...m, status: 'failed', error: sendErrorText(e) } : m)),
        }));
      try {
        const kind = (pending.kind ?? 'text') as Draft['kind'];
        let meta = pending.meta ?? {};
        if (kind === 'image' && !meta.path) {
          const local = meta as { localUri?: string; width?: number; height?: number };
          const uploaded = await repository.uploadPhoto(conversationId, local.localUri ?? '', local.width ?? 1, local.height ?? 1);
          meta = { ...meta, ...uploaded };
          setMessagesById((prev) => ({
            ...prev,
            [conversationId]: (prev[conversationId] ?? []).map((m) => (m.clientId === clientId ? { ...m, meta } : m)),
          }));
        }
        const { localUri: _localUri, ...serverMeta } = meta as Record<string, unknown> & { localUri?: string };
        const stored = await repository.send(conversationId, { kind, body: pending.body, meta: serverMeta }, user, clientId);
        // Keep the local preview so the photo doesn't flash while its signed URL loads.
        const merged = kind === 'image' ? { ...stored, meta: { ...stored.meta, localUri: (meta as { localUri?: string }).localUri } } : stored;
        setMessagesById((prev) => ({ ...prev, [conversationId]: mergeMessages(prev[conversationId] ?? [], [merged]) }));
        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === conversationId
                ? { ...c, lastMessageAt: stored.createdAt, lastMessageBody: stored.body, lastMessageSender: user.displayName, lastMessageSenderId: user.id, lastMessageKind: kind }
                : c,
            )
            .sort((x, y) => (y.lastMessageAt ?? '').localeCompare(x.lastMessageAt ?? '')),
        );
      } catch (e) {
        markFailed(e);
      }
    },
    [user],
  );

  const enqueue = useCallback(
    (conversationId: string, kind: Draft['kind'], body: string, meta: Record<string, unknown>) => {
      const clientId = newClientId();
      const optimistic: Message = {
        id: `local-${clientId}`,
        conversationId,
        senderId: user.id,
        senderName: user.displayName,
        senderAvatarUrl: user.avatarUrl,
        body,
        createdAt: new Date().toISOString(),
        deletedAt: null,
        clientId,
        kind,
        meta,
        status: 'sending',
      };
      // Update the ref too, so deliver() sees the pending copy before React re-renders.
      const next = { ...messagesRef.current, [conversationId]: [...(messagesRef.current[conversationId] ?? []), optimistic] };
      messagesRef.current = next;
      setMessagesById(next);
      void deliver(conversationId, clientId);
    },
    [user, deliver],
  );

  const send = useCallback(
    (conversationId: string, raw: string) => {
      const body = raw.trim();
      if (body) enqueue(conversationId, 'text', body, {});
    },
    [enqueue],
  );

  const sendPhoto = useCallback(
    (conversationId: string, photo: { uri: string; width: number; height: number }) =>
      enqueue(conversationId, 'image', 'Photo', { localUri: photo.uri, width: photo.width, height: photo.height }),
    [enqueue],
  );

  const sendSpot = useCallback(
    (conversationId: string, spot: SpotMeta) => enqueue(conversationId, 'spot', `Meet-up spot: ${spot.name}`, { ...spot }),
    [enqueue],
  );

  const retry = useCallback(
    (message: Message) => {
      if (message.status !== 'failed' || !message.clientId) return;
      const clientId = message.clientId;
      const next = {
        ...messagesRef.current,
        [message.conversationId]: (messagesRef.current[message.conversationId] ?? []).map((m) =>
          m.clientId === clientId ? { ...m, status: 'sending' as const, error: undefined } : m,
        ),
      };
      messagesRef.current = next;
      setMessagesById(next);
      void deliver(message.conversationId, clientId);
    },
    [deliver],
  );

  const setConversationState = useCallback(async (conversationId: string, state: { muted?: boolean; archived?: boolean }) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, muted: state.muted ?? c.muted, archivedAt: state.archived === undefined ? c.archivedAt : state.archived ? new Date().toISOString() : null }
          : c,
      ),
    );
    await repository.setState(conversationId, state);
  }, []);

  const openListingChat = useCallback(
    async (listingId: string) => {
      const id = await repository.openListing(listingId, user);
      await refreshConversations();
      return id;
    },
    [user, refreshConversations],
  );

  const makeOffer = useCallback(
    async (conversationId: string, amountCents: number) => {
      await repository.makeOffer(conversationId, amountCents);
      await Promise.all([loadOffers(conversationId), loadConversation(conversationId)]);
    },
    [loadOffers, loadConversation],
  );

  const respondToOffer = useCallback(
    async (offer: Offer, action: 'accept' | 'decline' | 'counter' | 'withdraw', amountCents?: number) => {
      await repository.respondToOffer(offer.id, action, amountCents);
      await Promise.all([loadOffers(offer.conversationId), loadConversation(offer.conversationId)]);
    },
    [loadOffers, loadConversation],
  );

  // Badge: unread messages in chats that are neither muted nor archived.
  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => (c.muted || c.archivedAt ? sum : sum + c.unreadCount), 0),
    [conversations],
  );

  // The app icon number (unread messages plus unread activity) is kept by lib/activity.

  const loadOlder = useCallback(async (conversationId: string) => {
    const list = (messagesRef.current[conversationId] ?? []).filter((m) => !m.status);
    const oldest = list[0];
    if (!oldest) return;
    setLoadingOlderIds((prev) => new Set(prev).add(conversationId));
    try {
      const page = await repository.loadMessages(conversationId, oldest.createdAt);
      setMessagesById((prev) => ({ ...prev, [conversationId]: mergeMessages(prev[conversationId] ?? [], page.messages) }));
      setReactionsById((prev) => ({ ...prev, [conversationId]: [...(prev[conversationId] ?? []), ...page.reactions] }));
      setHasMoreById((prev) => ({ ...prev, [conversationId]: page.hasMore }));
    } finally {
      setLoadingOlderIds((prev) => {
        const next = new Set(prev);
        next.delete(conversationId);
        return next;
      });
    }
  }, []);

  const toggleReaction = useCallback(
    async (message: Message, emoji: string) => {
      const current = reactionsById[message.conversationId] ?? [];
      const add = !current.some((r) => r.messageId === message.id && r.userId === user.id && r.emoji === emoji);
      const reaction = { messageId: message.id, userId: user.id, emoji };
      setReactionsById((prev) => ({ ...prev, [message.conversationId]: upsertReaction(prev[message.conversationId] ?? [], reaction, add) }));
      await repository.toggleReaction(message.id, emoji, user, add);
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
    },
    [user],
  );

  const report = useCallback(async (message: Message, input: ReportInput) => repository.report(message.id, input, user), [user]);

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
      const channel = channels.current[conversationId];
      const now = Date.now();
      if (!channel || now - (lastTypingSent.current[conversationId] ?? 0) < TYPING_EVERY_MS) return;
      lastTypingSent.current[conversationId] = now;
      void channel.send({ type: 'broadcast', event: 'typing', payload: { user_id: user.id, name: user.displayName } });
    },
    [user.id, user.displayName],
  );

  // Signed photo URLs last an hour; reuse them for 50 minutes.
  const photoUrls = useRef(new Map<string, { url: string; until: number }>());
  const photoUrl = useCallback(async (path: string, size: 'large' | 'zoom' = 'large') => {
    const key = `${size}:${path}`;
    const hit = photoUrls.current.get(key);
    if (hit && hit.until > Date.now()) return hit.url;
    const url = await repository.photoUrl(path, size);
    photoUrls.current.set(key, { url, until: Date.now() + 50 * 60_000 });
    return url;
  }, []);

  const setViewing = useCallback((conversationId: string, viewing: boolean) => {
    void repository.setViewing(conversationId, viewing).catch(() => undefined);
  }, []);

  const value = useMemo<MessagesContextValue>(
    () => ({
      conversations,
      isLoading,
      error,
      refreshConversations,
      openConversation,
      messagesById,
      reactionsById,
      readMarkersById,
      hasMoreById,
      loadingOlderIds,
      loadedIds,
      typingById,
      send,
      sendPhoto,
      sendSpot,
      retry,
      setConversationState,
      unreadTotal,
      photoUrl,
      offersById,
      openListingChat,
      makeOffer,
      respondToOffer,
      loadOlder,
      toggleReaction,
      deleteMessage,
      report,
      openDirect,
      notifyTyping,
      setViewing,
      realtimeConnected,
    }),
    [
      conversations, isLoading, error, refreshConversations, openConversation, messagesById, reactionsById, readMarkersById,
      hasMoreById, loadingOlderIds, loadedIds, typingById, send, sendPhoto, sendSpot, retry, setConversationState, unreadTotal, photoUrl, offersById, openListingChat, makeOffer, respondToOffer, loadOlder, toggleReaction, deleteMessage, report,
      openDirect, notifyTyping, setViewing, realtimeConnected,
    ],
  );

  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>;
}

export function useMessages(): MessagesContextValue {
  const ctx = useContext(MessagesContext);
  if (!ctx) throw new Error('useMessages must be used within MessagesProvider');
  return ctx;
}

/**
 * One conversation, loaded on open and kept live: messages (oldest first),
 * reactions, read markers, who is typing, and older-history paging. While the
 * screen is mounted and the app is in front, it tells the server the chat is
 * on screen so pushes for it are skipped.
 */
export function useConversation(conversationId: string): {
  messages: Message[];
  reactions: Reaction[];
  readMarkers: Record<string, string>;
  isLoading: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  typing: string[];
} {
  const { openConversation, messagesById, reactionsById, readMarkersById, hasMoreById, loadingOlderIds, loadedIds, typingById, loadOlder, setViewing } = useMessages();
  const { blockedIds } = useSafety();

  useEffect(() => openConversation(conversationId), [openConversation, conversationId]);

  // Viewing heartbeat: on now, every 30 s while in front, off when leaving or backgrounding.
  useEffect(() => {
    let active = AppState.currentState === 'active';
    if (active) setViewing(conversationId, true);
    const timer = setInterval(() => {
      if (active) setViewing(conversationId, true);
    }, VIEWING_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      setViewing(conversationId, active);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      setViewing(conversationId, false);
    };
  }, [conversationId, setViewing]);

  // The database already hides blocked senders; this also covers the mock and the moment between a block and the refetch.
  const messages = useMemo(
    () => (messagesById[conversationId] ?? []).filter((m) => !blockedIds.has(m.senderId)),
    [messagesById, conversationId, blockedIds],
  );

  const hasMore = hasMoreById[conversationId] ?? false;
  const loadingOlder = loadingOlderIds.has(conversationId);

  return {
    messages,
    reactions: reactionsById[conversationId] ?? [],
    readMarkers: readMarkersById[conversationId] ?? {},
    isLoading: !loadedIds.has(conversationId),
    hasMore,
    loadingOlder,
    loadOlder: () => {
      if (hasMore && !loadingOlder) void loadOlder(conversationId);
    },
    typing: Object.values(typingById[conversationId] ?? {}).map((t) => t.name),
  };
}
