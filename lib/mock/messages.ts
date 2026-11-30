import { MOCK_USER } from '@/lib/session';

/** Messaging domain types, shaped to the Supabase views message_details / conversation_summaries. */

export type ConversationType = 'group' | 'direct';

/** text, photo and meet-up spot come from people; system and offer_event lines from the server. */
export type MessageKind = 'text' | 'image' | 'spot' | 'system' | 'offer_event';

export interface PhotoMeta {
  path?: string;
  width?: number;
  height?: number;
  /** Local only: the picked file, shown while the upload runs (and for retry). */
  localUri?: string;
}

/** The listing a marketplace chat is about (readable by both people even after it sells). */
export interface ConversationListing {
  id: string;
  title: string;
  status: 'active' | 'pending' | 'sold' | 'expired' | 'removed';
  priceCents: number;
  coverPath: string | null;
  sellerId: string;
  /** True in the chat with the person it sold to. */
  soldToBuyer?: boolean;
  /** Lesson chats: no offers, safety tips, lesson price text (docs/lessons-design.md). */
  kind?: 'gear' | 'lesson';
  priceUnit?: 'session' | 'hour' | 'package' | 'free' | null;
  lessonSessions?: number | null;
}

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'countered' | 'expired';

export interface Offer {
  id: string;
  conversationId: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  createdBy: string;
  parentId: string | null;
  amountCents: number;
  status: OfferStatus;
  createdAt: string;
  respondedAt: string | null;
}

export interface SpotMeta {
  name: string;
  latitude: number;
  longitude: number;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  groupId: string | null;
  /** Group name for group chats; other participant(s) for direct. */
  title: string;
  lastMessageAt: string | null;
  lastMessageBody: string;
  lastMessageSender: string;
  unreadCount: number;
  /** Direct conversations only: the other participant. */
  otherUserId?: string | null;
  /** Who sent the latest message, and what kind it was (for "You:" and "Photo" previews). */
  lastMessageSenderId?: string | null;
  lastMessageKind?: MessageKind | null;
  /** My own settings for this chat. */
  muted?: boolean;
  archivedAt?: string | null;
  /** Marketplace chats: the listing, and which member is the buyer. */
  listing?: ConversationListing | null;
  buyerId?: string | null;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  body: string;
  createdAt: string;
  deletedAt: string | null;
  /** Client-generated id; matches an optimistic copy to the stored row. */
  clientId?: string | null;
  kind?: MessageKind;
  /** PhotoMeta for image, SpotMeta for spot; server-validated. */
  meta?: Record<string, unknown>;
  /** Local only: an optimistic copy still sending, or one that failed (tap to retry). */
  status?: 'sending' | 'failed';
  /** Local only: why a send failed, in user words. */
  error?: string;
}

export interface Reaction {
  messageId: string;
  userId: string;
  emoji: string;
}

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const MOCK_CONVERSATIONS: Conversation[] = [
  { id: 'c-g-001', type: 'group', groupId: 'g-001', title: 'Riverside Hawks U12', lastMessageAt: minutesAgo(12), lastMessageBody: 'Field 3 is confirmed for tomorrow.', lastMessageSender: 'Dana Whitfield', unreadCount: 2 },
  { id: 'c-g-002', type: 'group', groupId: 'g-002', title: 'Thursday Night Pickup', lastMessageAt: minutesAgo(180), lastMessageBody: 'Gym opens at 7.', lastMessageSender: 'Marcus Hill', unreadCount: 0 },
  { id: 'c-d-001', type: 'direct', groupId: null, title: 'Sam Okafor', lastMessageAt: minutesAgo(1440), lastMessageBody: 'Thanks coach!', lastMessageSender: 'Sam Okafor', unreadCount: 0 },
];

export const MOCK_MESSAGES: Message[] = [
  { id: 'm-001', conversationId: 'c-g-001', senderId: MOCK_USER.id, senderName: MOCK_USER.displayName, senderAvatarUrl: null, body: 'Reminder: practice tomorrow at 5:30. Bring both jerseys.', createdAt: minutesAgo(60), deletedAt: null },
  { id: 'm-002', conversationId: 'c-g-001', senderId: 'u-sam', senderName: 'Sam Okafor', senderAvatarUrl: null, body: 'Which field?', createdAt: minutesAgo(30), deletedAt: null },
  { id: 'm-003', conversationId: 'c-g-001', senderId: 'u-dana', senderName: 'Dana Whitfield', senderAvatarUrl: null, body: 'Field 3 is confirmed for tomorrow.', createdAt: minutesAgo(12), deletedAt: null },
  { id: 'm-004', conversationId: 'c-g-002', senderId: 'u-marcus', senderName: 'Marcus Hill', senderAvatarUrl: null, body: 'Gym opens at 7.', createdAt: minutesAgo(180), deletedAt: null },
  { id: 'm-005', conversationId: 'c-d-001', senderId: MOCK_USER.id, senderName: MOCK_USER.displayName, senderAvatarUrl: null, body: 'Great game Saturday, Sam.', createdAt: minutesAgo(1500), deletedAt: null },
  { id: 'm-006', conversationId: 'c-d-001', senderId: 'u-sam', senderName: 'Sam Okafor', senderAvatarUrl: null, body: 'Thanks coach!', createdAt: minutesAgo(1440), deletedAt: null },
];

export const MOCK_REACTIONS: Reaction[] = [
  { messageId: 'm-001', userId: 'u-sam', emoji: '👍' },
  { messageId: 'm-001', userId: 'u-lee', emoji: '👍' },
  { messageId: 'm-003', userId: MOCK_USER.id, emoji: '🙌' },
];
