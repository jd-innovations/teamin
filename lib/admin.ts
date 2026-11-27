import type { ReportCategory } from '@/lib/reports';
import { supabase } from '@/lib/supabase';

/**
 * Admin dashboard operations (Phase 6.5). Web-only UI; every call is gated
 * server-side by app.is_admin() policies, so this file is a thin typed
 * wrapper. There is no mock: the dashboard requires a Supabase project.
 */

function client() {
  if (!supabase) throw new Error('The admin dashboard needs Supabase configured (see .env.example).');
  return supabase;
}

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------

export interface AdminPromoCode {
  id: string;
  code: string;
  title: string;
  description: string;
  discountText: string;
  partnerName: string;
  maxRedemptions: number | null;
  startsAt: string;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
  redemptionCount: number;
}

export interface CreatePromoCodeInput {
  code: string;
  title: string;
  description: string;
  discountText: string;
  partnerName: string;
  maxRedemptions: number | null;
  expiresAt: string | null;
}

interface PromoRow {
  id: string;
  code: string;
  title: string;
  description: string;
  discount_text: string;
  partner_name: string;
  max_redemptions: number | null;
  starts_at: string;
  expires_at: string | null;
  active: boolean;
  created_at: string;
  redemption_count: number;
}

const toPromo = (r: PromoRow): AdminPromoCode => ({
  id: r.id,
  code: r.code,
  title: r.title,
  description: r.description,
  discountText: r.discount_text,
  partnerName: r.partner_name,
  maxRedemptions: r.max_redemptions,
  startsAt: r.starts_at,
  expiresAt: r.expires_at,
  active: r.active,
  createdAt: r.created_at,
  redemptionCount: Number(r.redemption_count ?? 0),
});

export async function listPromoCodes(): Promise<AdminPromoCode[]> {
  const { data, error } = await client().from('admin_promo_code_stats').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data as PromoRow[]).map(toPromo);
}

export async function createPromoCode(input: CreatePromoCodeInput, createdBy: string): Promise<void> {
  const { error } = await client().from('promo_codes').insert({
    code: input.code,
    title: input.title,
    description: input.description,
    discount_text: input.discountText,
    partner_name: input.partnerName,
    max_redemptions: input.maxRedemptions,
    expires_at: input.expiresAt,
    created_by: createdBy,
  });
  if (error) throw error;
}

export async function setPromoCodeActive(id: string, active: boolean): Promise<void> {
  const { error } = await client().from('promo_codes').update({ active }).eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface AdminUser {
  id: string;
  displayName: string;
  role: 'member' | 'admin';
  bannedAt: string | null;
  bannedReason: string | null;
  createdAt: string;
  groupCount: number;
  activeListings: number;
}

interface UserRow {
  id: string;
  display_name: string;
  role: 'member' | 'admin';
  banned_at: string | null;
  banned_reason: string | null;
  created_at: string;
  group_count: number;
  active_listings: number;
}

export async function listUsers(): Promise<AdminUser[]> {
  const { data, error } = await client().from('admin_users').select('*').order('display_name');
  if (error) throw error;
  return (data as UserRow[]).map((r) => ({
    id: r.id,
    displayName: r.display_name,
    role: r.role,
    bannedAt: r.banned_at,
    bannedReason: r.banned_reason,
    createdAt: r.created_at,
    groupCount: Number(r.group_count ?? 0),
    activeListings: Number(r.active_listings ?? 0),
  }));
}

export async function updateUser(id: string, patch: { displayName?: string; role?: 'member' | 'admin' }): Promise<void> {
  const { error } = await client()
    .from('profiles')
    .update({ ...(patch.displayName !== undefined ? { display_name: patch.displayName } : {}), ...(patch.role ? { role: patch.role } : {}) })
    .eq('id', id);
  if (error) throw error;
}

export async function banUser(id: string, reason: string): Promise<void> {
  const { error } = await client().from('profiles').update({ banned_at: new Date().toISOString(), banned_reason: reason }).eq('id', id);
  if (error) throw error;
}

export async function unbanUser(id: string): Promise<void> {
  const { error } = await client().from('profiles').update({ banned_at: null, banned_reason: null }).eq('id', id);
  if (error) throw error;
}

/** Hard delete. Cascades memberships, messages remain attributed until Phase 8 adds anonymisation. */
export async function deleteUser(id: string): Promise<void> {
  const { error } = await client().from('profiles').delete().eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

export interface AdminGroup {
  id: string;
  name: string;
  sport: string;
  description: string;
  joinCode: string;
  creatorName: string;
  memberCount: number;
  createdAt: string;
}

interface GroupRow {
  id: string;
  name: string;
  sport: string;
  description: string;
  join_code: string;
  creator_name: string;
  member_count: number;
  created_at: string;
}

export async function listGroups(): Promise<AdminGroup[]> {
  const { data, error } = await client().from('admin_groups').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data as GroupRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    sport: r.sport,
    description: r.description,
    joinCode: r.join_code,
    creatorName: r.creator_name,
    memberCount: Number(r.member_count ?? 0),
    createdAt: r.created_at,
  }));
}

export async function updateGroup(id: string, patch: { name?: string; sport?: string; description?: string }): Promise<void> {
  const { error } = await client().from('groups').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteGroup(id: string): Promise<void> {
  const { error } = await client().from('groups').delete().eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Marketplace moderation
// ---------------------------------------------------------------------------

export interface AdminListing {
  id: string;
  title: string;
  sellerName: string;
  categoryName: string;
  priceCents: number;
  status: 'active' | 'pending' | 'sold' | 'expired' | 'removed';
  createdAt: string;
}

export async function listListings(): Promise<AdminListing[]> {
  const { data, error } = await client().from('listing_cards').select('id,title,seller_name,category_name,price_cents,status,created_at').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data as { id: string; title: string; seller_name: string; category_name: string; price_cents: number; status: AdminListing['status']; created_at: string }[]).map((r) => ({
    id: r.id,
    title: r.title,
    sellerName: r.seller_name,
    categoryName: r.category_name,
    priceCents: r.price_cents,
    status: r.status,
    createdAt: r.created_at,
  }));
}

/** Admins remove or restore; every status change goes through set_listing_status. */
export async function setListingStatus(id: string, status: 'removed' | 'active'): Promise<void> {
  const { error } = await client().rpc('set_listing_status', { p_listing_id: id, p_action: status === 'removed' ? 'remove' : 'restore' });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Message reports
// ---------------------------------------------------------------------------

export interface AdminReport {
  reportId: string;
  reason: string;
  status: 'open' | 'actioned' | 'dismissed';
  reportedAt: string;
  messageId: string;
  messageBody: string;
  messageDeletedAt: string | null;
  senderId: string;
  senderName: string;
  senderBannedAt: string | null;
  reporterName: string;
  category: ReportCategory;
}

interface ReportRow {
  report_id: string;
  reason: string;
  status: AdminReport['status'];
  reported_at: string;
  message_id: string;
  message_body: string;
  message_deleted_at: string | null;
  sender_id: string;
  sender_name: string;
  sender_banned_at: string | null;
  reporter_name: string;
  category: ReportCategory;
}

export async function listReports(): Promise<AdminReport[]> {
  const { data, error } = await client().from('admin_report_queue').select('*').order('reported_at', { ascending: false });
  if (error) throw error;
  return (data as ReportRow[]).map((r) => ({
    reportId: r.report_id,
    reason: r.reason,
    status: r.status,
    reportedAt: r.reported_at,
    messageId: r.message_id,
    messageBody: r.message_body,
    messageDeletedAt: r.message_deleted_at,
    senderId: r.sender_id,
    senderName: r.sender_name,
    senderBannedAt: r.sender_banned_at,
    reporterName: r.reporter_name,
    category: r.category,
  }));
}

export async function removeMessage(messageId: string): Promise<void> {
  const { error } = await client().from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', messageId);
  if (error) throw error;
}

export async function resolveReport(reportId: string, status: 'actioned' | 'dismissed', resolvedBy: string): Promise<void> {
  const { error } = await client().from('message_reports').update({ status, resolved_at: new Date().toISOString(), resolved_by: resolvedBy }).eq('id', reportId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Content reports (content_reports): members, listings and group content
// ---------------------------------------------------------------------------

export type AdminContentTarget = 'listing' | 'user' | 'group' | 'event' | 'announcement' | 'group_file';

export interface AdminContentReport {
  reportId: string;
  targetType: AdminContentTarget;
  reason: string;
  status: 'open' | 'actioned' | 'dismissed';
  reportedAt: string;
  listingId: string | null;
  listingTitle: string | null;
  listingStatus: AdminListing['status'] | null;
  reportedUserId: string;
  reportedUserName: string;
  reportedUserBannedAt: string | null;
  reporterName: string;
  category: ReportCategory;
  targetGroupId: string | null;
  targetGroupName: string | null;
  eventId: string | null;
  eventTitle: string | null;
  announcementId: string | null;
  announcementExcerpt: string | null;
  fileId: string | null;
  fileName: string | null;
  filePath: string | null;
}

interface ContentReportRow {
  report_id: string;
  target_type: AdminContentReport['targetType'];
  reason: string;
  status: AdminContentReport['status'];
  reported_at: string;
  listing_id: string | null;
  listing_title: string | null;
  listing_status: AdminListing['status'] | null;
  reported_user_id: string;
  reported_user_name: string;
  reported_user_banned_at: string | null;
  reporter_name: string;
  category: ReportCategory;
  target_group_id: string | null;
  target_group_name: string | null;
  event_id: string | null;
  event_title: string | null;
  announcement_id: string | null;
  announcement_excerpt: string | null;
  file_id: string | null;
  file_name: string | null;
  file_path: string | null;
}

export async function listContentReports(): Promise<AdminContentReport[]> {
  const { data, error } = await client().from('admin_content_report_queue').select('*').order('reported_at', { ascending: false });
  if (error) throw error;
  return (data as ContentReportRow[]).map((r) => ({
    reportId: r.report_id,
    targetType: r.target_type,
    reason: r.reason,
    status: r.status,
    reportedAt: r.reported_at,
    listingId: r.listing_id,
    listingTitle: r.listing_title,
    listingStatus: r.listing_status,
    reportedUserId: r.reported_user_id,
    reportedUserName: r.reported_user_name,
    reportedUserBannedAt: r.reported_user_banned_at,
    reporterName: r.reporter_name,
    category: r.category,
    targetGroupId: r.target_group_id,
    targetGroupName: r.target_group_name,
    eventId: r.event_id,
    eventTitle: r.event_title,
    announcementId: r.announcement_id,
    announcementExcerpt: r.announcement_excerpt,
    fileId: r.file_id,
    fileName: r.file_name,
    filePath: r.file_path,
  }));
}

/** Takes down reported group content (site-admin delete policies, docs/moderation-design.md). */
export async function removeEvent(id: string): Promise<void> {
  const { error } = await client().from('events').delete().eq('id', id);
  if (error) throw error;
}

export async function removeAnnouncement(id: string): Promise<void> {
  const { error } = await client().from('announcements').delete().eq('id', id);
  if (error) throw error;
}

/** Deletes the stored file first, then its row, so the file can't be opened by an old path. */
export async function removeGroupFile(id: string, storagePath: string | null): Promise<void> {
  if (storagePath) {
    const { error: storageError } = await client().storage.from('group-files').remove([storagePath]);
    if (storageError) throw storageError;
  }
  const { error } = await client().from('group_files').delete().eq('id', id);
  if (error) throw error;
}

export async function resolveContentReport(reportId: string, status: 'actioned' | 'dismissed', resolvedBy: string): Promise<void> {
  const { error } = await client().from('content_reports').update({ status, resolved_at: new Date().toISOString(), resolved_by: resolvedBy }).eq('id', reportId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Directory moderation
// ---------------------------------------------------------------------------

export interface AdminDirectoryEntry {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bannedAt: string | null;
  listed: boolean;
  adultConfirmed: boolean;
  role: string;
  bio: string;
  areaName: string;
  sports: { sport: string; skill: string }[];
  updatedAt: string;
  hiddenAt: string | null;
  hiddenReason: string;
  openReports: number;
}

interface DirectoryRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  banned_at: string | null;
  listed: boolean;
  adult_confirmed_at: string | null;
  role: string;
  bio: string;
  area_name: string;
  sports: { sport: string; skill: string }[] | null;
  updated_at: string;
  hidden_at: string | null;
  hidden_reason: string;
  open_reports: number;
}

export async function listDirectoryEntries(): Promise<AdminDirectoryEntry[]> {
  const { data, error } = await client().from('admin_directory').select('*').order('updated_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data as DirectoryRow[]).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    bannedAt: r.banned_at,
    listed: r.listed,
    adultConfirmed: r.adult_confirmed_at !== null,
    role: r.role,
    bio: r.bio,
    areaName: r.area_name,
    sports: r.sports ?? [],
    updatedAt: r.updated_at,
    hiddenAt: r.hidden_at,
    hiddenReason: r.hidden_reason,
    openReports: Number(r.open_reports ?? 0),
  }));
}

/** Hide or unhide someone in directory search. They keep their account and can still see their entry. */
export async function setDirectoryHidden(userId: string, hidden: boolean, reason = ''): Promise<void> {
  const { error } = await client().rpc('admin_set_directory_hidden', { p_user_id: userId, p_hidden: hidden, p_reason: reason });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Marketplace offers (read-only)
// ---------------------------------------------------------------------------

export type AdminOfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'countered' | 'expired';

export interface AdminOffer {
  id: string;
  listingId: string;
  listingTitle: string;
  listingStatus: AdminListing['status'];
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  madeBy: 'buyer' | 'seller';
  amountCents: number;
  askingCents: number;
  status: AdminOfferStatus;
  createdAt: string;
  respondedAt: string | null;
}

interface OfferRow {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_status: AdminListing['status'];
  buyer_id: string;
  buyer_name: string;
  seller_id: string;
  seller_name: string;
  made_by: 'buyer' | 'seller';
  amount_cents: number;
  asking_cents: number;
  status: AdminOfferStatus;
  created_at: string;
  responded_at: string | null;
}

export async function listOffers(): Promise<AdminOffer[]> {
  const { data, error } = await client().from('admin_offers').select('*').order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return (data as OfferRow[]).map((r) => ({
    id: r.id,
    listingId: r.listing_id,
    listingTitle: r.listing_title,
    listingStatus: r.listing_status,
    buyerId: r.buyer_id,
    buyerName: r.buyer_name,
    sellerId: r.seller_id,
    sellerName: r.seller_name,
    madeBy: r.made_by,
    amountCents: r.amount_cents,
    askingCents: r.asking_cents,
    status: r.status,
    createdAt: r.created_at,
    respondedAt: r.responded_at,
  }));
}
