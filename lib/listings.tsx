import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
  MOCK_CATEGORIES,
  MOCK_LISTINGS,
  type Listing,
  type ListingCategory,
  type ListingCondition,
  type ListingStatus,
} from '@/lib/mock/listings';
import { haptics } from '@/lib/haptics';
import { imageUploadErrorText, isImageUploadError } from '@/lib/imageUpload';
import { readUploadImage, UPLOAD_MAX_SIDE } from '@/lib/uploadImage';
import { MAX_RENEWALS, RENEW_WINDOW_DAYS } from '@/lib/mock/listings';
import { useSafety } from '@/lib/safety';
import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { moderationErrorText } from '@/lib/moderation';
import { lessonPriceText, type LessonDetails, type LessonFormat, type LessonLevel, type LessonMode, type LessonPriceUnit, type ListingKind } from '@/lib/lessons';
import { UPLOAD_CACHE_SECONDS } from '@/lib/imageSize';

export type { Listing, ListingCategory, ListingCondition, ListingStatus };
export type { LessonDetails, ListingKind };
export { CONDITION_LABEL, MAX_RENEWALS, RENEW_WINDOW_DAYS } from '@/lib/mock/listings';

/** Seller actions, all through the set_listing_status RPC. */
export type ListingAction = 'pending' | 'available' | 'sold' | 'renew' | 'remove';

/** Someone who messaged about a listing: a choice for "Who bought it?". */
export interface ListingBuyer {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export const STATUS_LABEL: Record<ListingStatus, string> = {
  active: 'Active',
  pending: 'Pending',
  sold: 'Sold',
  expired: 'Expired',
  removed: 'Removed',
};

/** Lessons pause instead of going "pending" (same status underneath). */
export function statusLabel(listing: Pick<Listing, 'status' | 'kind'>): string {
  if (listing.kind === 'lesson' && listing.status === 'pending') return 'Paused';
  return STATUS_LABEL[listing.status];
}

/** Category names double as sports for lessons; the catch-all reads "Other equipment" for gear. */
export function categoryLabel(name: string, kind: ListingKind): string {
  return kind === 'lesson' && name === 'Other equipment' ? 'Other sport' : name;
}

const DAY_MS = 86_400_000;

/** Whole days until expiry (0 when past). */
export function daysLeft(listing: Pick<Listing, 'expiresAt'>, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(listing.expiresAt).getTime() - now) / DAY_MS));
}

/** Renew is offered in the last week, and to relist something expired or sold. */
export function canRenew(listing: Pick<Listing, 'status' | 'expiresAt' | 'renewCount'>): boolean {
  if (listing.renewCount >= MAX_RENEWALS) return false;
  if (listing.status === 'expired' || listing.status === 'sold') return true;
  return (listing.status === 'active' || listing.status === 'pending') && daysLeft(listing) <= RENEW_WINDOW_DAYS;
}

export function listingErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const err = e as { code?: string; message?: string } | null;
  const msg = err?.message ?? '';
  if (err?.code === 'P0010' || msg.includes('renew_limit')) return `This listing has been renewed ${MAX_RENEWALS} times. Post it again as a new listing.`;
  if (msg.includes('too_early_to_renew')) return `You can renew in the last ${RENEW_WINDOW_DAYS} days before it expires.`;
  if (msg.includes('invalid_transition')) return 'That listing changed in the meantime. Pull to refresh.';
  if (msg.includes('listing_not_editable')) return "Sold and removed listings can't be edited.";
  if (msg.includes('invalid_buyer')) return 'That person has no chat about this listing.';
  if (msg.includes('listing_kind_fixed')) return "A listing can't switch between gear and lessons. Post a new one instead.";
  if (msg.includes('listings_kind_fields')) return 'Check the lesson details and try again.';
  if (isImageUploadError(e)) return imageUploadErrorText(e);
  return 'Could not update the listing. Check your connection and try again.';
}

/** Marketplace data layer: browse/search/filter, create with photos, mark sold. */

export interface ListingFilter {
  /** Marketplace shows gear or lessons, never both at once. */
  kind: ListingKind;
  categoryId: string | null;
  query: string;
}

export interface CreateListingInput {
  categoryId: string;
  title: string;
  description: string;
  priceCents: number;
  kind: ListingKind;
  /** Gear only. */
  condition: ListingCondition | null;
  /** Lessons only. */
  lesson: LessonDetails | null;
  /** Lessons: the poster confirmed they're 18 or older (required by the database). */
  adultConfirmed: boolean;
  locationText: string;
  /** Approximate pickup area; the database rounds these to ~1 km. */
  latitude: number | null;
  longitude: number | null;
  /** Local image URIs (from the picker) in display order. */
  imageUris: string[];
}

/** A photo in the listing form: existing ones have a storage path, new ones only a local uri. */
export interface ListingPhoto {
  uri: string;
  path: string | null;
}

export interface UpdateListingInput extends Omit<CreateListingInput, 'imageUris' | 'kind' | 'adultConfirmed'> {
  photos: ListingPhoto[];
}

interface ListingsRepository {
  update(id: string, input: UpdateListingInput, user: SessionUser, onProgress?: (done: number, total: number) => void): Promise<Listing>;
  loadCategories(): Promise<ListingCategory[]>;
  search(filter: ListingFilter, user: SessionUser): Promise<Listing[]>;
  get(id: string): Promise<Listing | null>;
  create(input: CreateListingInput, user: SessionUser, onProgress?: (done: number, total: number) => void): Promise<Listing>;
  changeStatus(id: string, action: ListingAction, buyerId: string | null): Promise<ListingStatus>;
  loadMine(user: SessionUser): Promise<Listing[]>;
  loadBySeller(sellerId: string): Promise<Listing[]>;
  loadBuyers(listingId: string): Promise<ListingBuyer[]>;
  loadFavoriteIds(user: SessionUser): Promise<Set<string>>;
  loadFavorites(user: SessionUser): Promise<Listing[]>;
  setFavorite(listingId: string, favorited: boolean, user: SessionUser): Promise<void>;
}

// ---------------------------------------------------------------------------
// Mock repository
// ---------------------------------------------------------------------------

function createMockRepository(): ListingsRepository {
  let listings = [...MOCK_LISTINGS];
  const favorites = new Set<string>();

  const matches = (l: Listing, filter: ListingFilter, user: SessionUser) => {
    if (l.status !== 'active' && l.status !== 'pending') return false;
    void user;
    if (l.kind !== filter.kind) return false;
    if (filter.categoryId && l.categoryId !== filter.categoryId) return false;
    const q = filter.query.trim().toLowerCase();
    return !q || l.title.toLowerCase().includes(q) || l.description.toLowerCase().includes(q);
  };

  return {
    async loadCategories() {
      return [...MOCK_CATEGORIES];
    },
    async search(filter, user) {
      return listings.filter((l) => matches(l, filter, user)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async get(id) {
      return listings.find((l) => l.id === id) ?? null;
    },
    async create(input, user) {
      const category = MOCK_CATEGORIES.find((c) => c.id === input.categoryId);
      const listing: Listing = {
        id: `l-${Date.now().toString(36)}`,
        sellerId: user.id,
        sellerName: user.displayName,
        sellerAvatarUrl: user.avatarUrl,
        categoryId: input.categoryId,
        categoryName: category?.name ?? 'Other equipment',
        title: input.title.trim(),
        description: input.description.trim(),
        priceCents: input.priceCents,
        kind: input.kind,
        condition: input.kind === 'gear' ? input.condition : null,
        lesson: input.kind === 'lesson' ? input.lesson : null,
        status: 'active',
        expiresAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
        renewCount: 0,
        soldTo: null,
        locationText: input.locationText.trim(),
        latitude: input.latitude === null ? null : Math.round(input.latitude * 100) / 100,
        longitude: input.longitude === null ? null : Math.round(input.longitude * 100) / 100,
        createdAt: new Date().toISOString(),
        imageUrls: input.imageUris,
        imagePaths: input.imageUris,
      };
      listings = [listing, ...listings];
      return listing;
    },
    async update(id, input) {
      const l = listings.find((x) => x.id === id);
      if (!l) throw new Error('listing_not_found');
      const category = MOCK_CATEGORIES.find((c) => c.id === input.categoryId);
      const next: Listing = {
        ...l,
        categoryId: input.categoryId,
        categoryName: category?.name ?? l.categoryName,
        title: input.title.trim(),
        description: input.description.trim(),
        priceCents: input.priceCents,
        condition: l.kind === 'gear' ? input.condition : null,
        lesson: l.kind === 'lesson' ? input.lesson : null,
        locationText: input.locationText.trim(),
        latitude: input.latitude === null ? null : Math.round(input.latitude * 100) / 100,
        longitude: input.longitude === null ? null : Math.round(input.longitude * 100) / 100,
        imageUrls: input.photos.map((p) => p.uri),
        imagePaths: input.photos.map((p) => p.path ?? p.uri),
      };
      listings = listings.map((x) => (x.id === id ? next : x));
      return next;
    },
    async changeStatus(id, action, buyerId) {
      const l = listings.find((x) => x.id === id);
      if (!l) throw new Error('listing_not_found');
      const next: Listing =
        action === 'pending'
          ? { ...l, status: 'pending' }
          : action === 'available'
            ? { ...l, status: 'active' }
            : action === 'sold'
              ? { ...l, status: 'sold', soldTo: buyerId }
              : action === 'remove'
                ? { ...l, status: 'removed' }
                : {
                    ...l,
                    status: l.status === 'pending' ? 'pending' : 'active',
                    expiresAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
                    renewCount: l.renewCount + 1,
                    soldTo: null,
                  };
      listings = listings.map((x) => (x.id === id ? next : x));
      return next.status;
    },
    async loadMine(user) {
      return listings.filter((l) => l.sellerId === user.id);
    },
    async loadBySeller(sellerId) {
      return listings.filter((l) => l.sellerId === sellerId && (l.status === 'active' || l.status === 'pending'));
    },
    async loadBuyers() {
      return [];
    },
    async loadFavoriteIds() {
      return new Set(favorites);
    },
    async loadFavorites() {
      const order = [...favorites].reverse();
      return order
        .map((id) => listings.find((l) => l.id === id))
        .filter((l): l is Listing => !!l && (l.status === 'active' || l.status === 'pending'));
    },
    async setFavorite(listingId, favorited) {
      if (favorited) favorites.add(listingId);
      else favorites.delete(listingId);
    },
  };
}

// ---------------------------------------------------------------------------
// Supabase repository
// ---------------------------------------------------------------------------

const BUCKET = 'listing-images';

/** Public URL for a listing photo path (the mock keeps local URIs as they are). */
export function listingImageUrl(path: string): string {
  if (!supabase || /^(https?|file|blob|data):/.test(path)) return path;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

interface CardRow {
  id: string;
  seller_id: string;
  seller_name: string;
  seller_avatar_url: string | null;
  category_id: string;
  category_name: string;
  title: string;
  description: string;
  price_cents: number;
  condition: ListingCondition | null;
  status: ListingStatus;
  location_text: string;
  kind: ListingKind | null;
  lesson_format: LessonFormat | null;
  lesson_minutes: number | null;
  price_unit: LessonPriceUnit | null;
  lesson_sessions: number | null;
  lesson_levels: LessonLevel[] | null;
  lesson_mode: LessonMode | null;
  availability_text: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  cover_path: string | null;
  image_count: number;
  expires_at: string;
  renew_count: number;
  sold_to: string | null;
}

/** The lesson columns for an insert or update (all null for gear, as the database requires). */
function lessonColumns(lesson: LessonDetails | null) {
  return {
    lesson_format: lesson?.format ?? null,
    lesson_minutes: lesson?.minutes ?? null,
    price_unit: lesson?.priceUnit ?? null,
    lesson_sessions: lesson?.priceUnit === 'package' ? lesson.sessions : null,
    lesson_levels: lesson?.levels ?? null,
    lesson_mode: lesson?.mode ?? null,
    availability_text: lesson?.availability.trim() ?? '',
  };
}

function createSupabaseRepository(client: NonNullable<typeof supabase>): ListingsRepository {
  const publicUrl = (path: string) => client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  const toListing = (r: CardRow, imagePaths?: string[]): Listing => ({
    id: r.id,
    sellerId: r.seller_id,
    sellerName: r.seller_name,
    sellerAvatarUrl: r.seller_avatar_url,
    categoryId: r.category_id,
    categoryName: r.category_name,
    title: r.title,
    description: r.description,
    priceCents: r.price_cents,
    kind: r.kind ?? 'gear',
    condition: r.condition,
    lesson:
      r.kind === 'lesson'
        ? {
            format: r.lesson_format ?? 'private',
            minutes: r.lesson_minutes ?? 60,
            priceUnit: r.price_unit ?? 'session',
            sessions: r.lesson_sessions,
            levels: r.lesson_levels ?? [],
            mode: r.lesson_mode ?? 'in_person',
            availability: r.availability_text ?? '',
          }
        : null,
    status: r.status,
    locationText: r.location_text,
    latitude: r.latitude,
    longitude: r.longitude,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    renewCount: r.renew_count ?? 0,
    soldTo: r.sold_to ?? null,
    imageUrls: (imagePaths ?? (r.cover_path ? [r.cover_path] : [])).map(publicUrl),
    imagePaths: imagePaths ?? (r.cover_path ? [r.cover_path] : []),
  });

  async function loadImagePaths(listingId: string): Promise<string[]> {
    const { data, error } = await client.from('listing_images').select('storage_path, position').eq('listing_id', listingId).order('position');
    if (error) throw error;
    return (data as { storage_path: string }[]).map((r) => r.storage_path);
  }

  return {
    async loadCategories() {
      const { data, error } = await client.from('listing_categories').select('*').order('sort_order');
      if (error) throw error;
      return (data as { id: string; name: string; sort_order: number }[]).map((c) => ({ id: c.id, name: c.name, sortOrder: c.sort_order }));
    },
    async search(filter) {
      // Browse shows what can still be bought; your own other listings live under My listings.
      let q = client.from('listing_cards').select('*').eq('kind', filter.kind).in('status', ['active', 'pending']).order('created_at', { ascending: false }).limit(100);
      if (filter.categoryId) q = q.eq('category_id', filter.categoryId);
      const term = filter.query.trim();
      if (term) q = q.or(`title.ilike.%${term.replace(/[%,]/g, ' ')}%,description.ilike.%${term.replace(/[%,]/g, ' ')}%`);
      const { data, error } = await q;
      if (error) throw error;
      return (data as CardRow[]).map((r) => toListing(r));
    },
    async get(id) {
      const { data, error } = await client.from('listing_cards').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return toListing(data as CardRow, await loadImagePaths(id));
    },
    async create(input, user, onProgress) {
      const { data, error } = await client
        .from('listings')
        .insert({
          seller_id: user.id,
          category_id: input.categoryId,
          title: input.title.trim(),
          description: input.description.trim(),
          price_cents: input.priceCents,
          kind: input.kind,
          condition: input.kind === 'gear' ? input.condition : null,
          ...lessonColumns(input.kind === 'lesson' ? input.lesson : null),
          ...(input.kind === 'lesson' ? { adult_confirmed: input.adultConfirmed } : null),
          location_text: input.locationText.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
        })
        .select('id')
        .single();
      if (error) throw error;
      const listingId = (data as { id: string }).id;

      const paths: string[] = [];
      for (let i = 0; i < input.imageUris.length; i++) {
        onProgress?.(i, input.imageUris.length);
        const uri = input.imageUris[i]!;
        const image = await readUploadImage(uri, UPLOAD_MAX_SIDE.listing);
        const path = `${user.id}/${listingId}/${i}-${Date.now().toString(36)}.${image.ext}`;
        const { error: upErr } = await client.storage.from(BUCKET).upload(path, image.body, { contentType: image.contentType, upsert: false, cacheControl: UPLOAD_CACHE_SECONDS });
        if (upErr) throw upErr;
        const { error: imgErr } = await client.from('listing_images').insert({ listing_id: listingId, storage_path: path, position: i });
        if (imgErr) throw imgErr;
        paths.push(path);
      }
      onProgress?.(input.imageUris.length, input.imageUris.length);

      const created = await this.get(listingId);
      if (!created) throw new Error('Listing was not saved.');
      return created;
    },
    async update(id, input, user, onProgress) {
      const { error } = await client
        .from('listings')
        .update({
          category_id: input.categoryId,
          title: input.title.trim(),
          description: input.description.trim(),
          price_cents: input.priceCents,
          condition: input.lesson ? null : input.condition,
          ...lessonColumns(input.lesson),
          location_text: input.locationText.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
        })
        .eq('id', id);
      if (error) throw error;

      // Photos: drop the ones removed in the form, then append new uploads after the highest
      // position (positions are unique per listing and rows aren't updatable, so no reordering).
      const { data: rows, error: rowsErr } = await client.from('listing_images').select('id, storage_path, position').eq('listing_id', id);
      if (rowsErr) throw rowsErr;
      const current = rows as { id: string; storage_path: string; position: number }[];
      const kept = new Set(input.photos.map((p) => p.path).filter((p): p is string => p !== null));
      const dropped = current.filter((r) => !kept.has(r.storage_path));
      if (dropped.length > 0) {
        const { error: delErr } = await client.from('listing_images').delete().in('id', dropped.map((r) => r.id));
        if (delErr) throw delErr;
        // Best effort: the rows are gone either way, so a leftover file is only storage clutter.
        await client.storage.from(BUCKET).remove(dropped.map((r) => r.storage_path));
      }
      const added = input.photos.filter((p) => p.path === null);
      let position = current.reduce((max, r) => Math.max(max, r.position), -1) + 1;
      for (let i = 0; i < added.length; i++) {
        onProgress?.(i, added.length);
        const image = await readUploadImage(added[i]!.uri, UPLOAD_MAX_SIDE.listing);
        const path = `${user.id}/${id}/${position}-${Date.now().toString(36)}.${image.ext}`;
        const { error: upErr } = await client.storage.from(BUCKET).upload(path, image.body, { contentType: image.contentType, upsert: false, cacheControl: UPLOAD_CACHE_SECONDS });
        if (upErr) throw upErr;
        const { error: imgErr } = await client.from('listing_images').insert({ listing_id: id, storage_path: path, position });
        if (imgErr) throw imgErr;
        position += 1;
      }
      onProgress?.(added.length, added.length);

      const fresh = await this.get(id);
      if (!fresh) throw new Error('Listing was not saved.');
      return fresh;
    },
    async changeStatus(id, action, buyerId) {
      const { data, error } = await client.rpc('set_listing_status', { p_listing_id: id, p_action: action, p_buyer_id: buyerId });
      if (error) throw error;
      return data as ListingStatus;
    },
    async loadMine(user) {
      const { data, error } = await client
        .from('listing_cards')
        .select('*')
        .eq('seller_id', user.id)
        .neq('status', 'removed')
        .order('status_changed_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as CardRow[]).map((r) => toListing(r));
    },
    async loadBySeller(sellerId) {
      // listing_cards already drops sellers the viewer blocked; the profile screen skips this
      // call when the profile is unavailable (they blocked the viewer, or they're banned).
      const { data, error } = await client
        .from('listing_cards')
        .select('*')
        .eq('seller_id', sellerId)
        .in('status', ['active', 'pending'])
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data as CardRow[]).map((r) => toListing(r));
    },
    async loadBuyers(listingId) {
      const { data, error } = await client.from('conversations').select('buyer_id').eq('listing_id', listingId).not('buyer_id', 'is', null);
      if (error) throw error;
      const ids = [...new Set((data as { buyer_id: string }[]).map((r) => r.buyer_id))];
      if (ids.length === 0) return [];
      const { data: people, error: pErr } = await client.from('profiles').select('id, display_name, avatar_url').in('id', ids);
      if (pErr) throw pErr;
      return (people as { id: string; display_name: string; avatar_url: string | null }[])
        .map((p) => ({ id: p.id, displayName: p.display_name, avatarUrl: p.avatar_url }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
    },
    async loadFavoriteIds(user) {
      const { data, error } = await client.from('listing_favorites').select('listing_id').eq('user_id', user.id);
      if (error) throw error;
      return new Set((data as { listing_id: string }[]).map((r) => r.listing_id));
    },
    async loadFavorites(user) {
      const { data, error } = await client
        .from('listing_favorites')
        .select('listing_id')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      const ids = (data as { listing_id: string }[]).map((r) => r.listing_id);
      if (ids.length === 0) return [];
      // Others' sold, expired and removed listings aren't readable (RLS), and the view drops blocked sellers, so
      // only what you could still buy or book comes back.
      const { data: cards, error: cErr } = await client.from('listing_cards').select('*').in('id', ids).in('status', ['active', 'pending']);
      if (cErr) throw cErr;
      const byId = new Map((cards as CardRow[]).map((r) => [r.id, toListing(r)]));
      return ids.map((id) => byId.get(id)).filter((l): l is Listing => !!l);
    },
    async setFavorite(listingId, favorited, user) {
      if (favorited) {
        const { error } = await client.from('listing_favorites').insert({ user_id: user.id, listing_id: listingId });
        if (error && error.code !== '23505') throw error;
      } else {
        const { error } = await client.from('listing_favorites').delete().match({ user_id: user.id, listing_id: listingId });
        if (error) throw error;
      }
    },
  };
}

const repository: ListingsRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

const filterKey = (f: ListingFilter) => `${f.kind}|${f.categoryId ?? ''}|${f.query.trim().toLowerCase()}`;

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface ListingsContextValue {
  categories: ListingCategory[];
  listings: Listing[];
  filter: ListingFilter;
  setFilter: React.Dispatch<React.SetStateAction<ListingFilter>>;
  /** True only while nothing is cached for the current tab and filter. */
  isLoading: boolean;
  /** True during a pull to refresh (the only time the refresh spinner shows). */
  isRefreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Cached listing (from the feed or a prior fetch), for instant first render. */
  peek: (id: string) => Listing | undefined;
  /** Fresh fetch including all images. */
  getListing: (id: string) => Promise<Listing | null>;
  createListing: (input: CreateListingInput, onProgress?: (done: number, total: number) => void) => Promise<Listing>;
  updateListing: (id: string, input: UpdateListingInput, onProgress?: (done: number, total: number) => void) => Promise<Listing>;
  /** Runs a seller action and returns the listing as it now stands. */
  changeStatus: (id: string, action: ListingAction, buyerId?: string | null) => Promise<Listing | null>;
  markSold: (id: string, buyerId?: string | null) => Promise<Listing | null>;
  remove: (id: string) => Promise<Listing | null>;
  /** Your own listings in every status except removed. */
  loadMine: () => Promise<Listing[]>;
  /** Someone's active and pending listings, for their profile. */
  loadBySeller: (sellerId: string) => Promise<Listing[]>;
  /** People with a chat about this listing (seller only). */
  loadBuyers: (listingId: string) => Promise<ListingBuyer[]>;
  /** Listing ids the current user has saved. */
  favoriteIds: Set<string>;
  /** Saved listings that are still active or pending, most recently saved first. */
  loadFavorites: () => Promise<Listing[]>;
  toggleFavorite: (id: string) => Promise<void>;
}

const ListingsContext = createContext<ListingsContextValue | null>(null);

export function ListingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const { blockedIds } = useSafety();
  const [categories, setCategories] = useState<ListingCategory[]>([]);
  // Results per tab + category + search, so switching Gear | Lessons (or back to a category) shows the last results at
  // once while a fresh copy loads quietly. Stale responses can only fill their own key, so there's no race.
  const [results, setResults] = useState<Record<string, Listing[]>>({});
  const [filter, setFilter] = useState<ListingFilter>({ kind: 'gear', categoryId: null, query: '' });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, Listing>>({});
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    repository.loadCategories().then(setCategories).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user.id) return;
    repository.loadFavoriteIds(user).then(setFavoriteIds).catch(() => undefined);
  }, [user]);

  const fetchInto = useCallback(
    async (f: ListingFilter) => {
      const result = await repository.search(f, user);
      setResults((prev) => ({ ...prev, [filterKey(f)]: result }));
      setCache((prev) => ({ ...prev, ...Object.fromEntries(result.map((l) => [l.id, prev[l.id] ?? l])) }));
    },
    [user],
  );

  const key = filterKey(filter);
  const current = results[key];

  useEffect(() => {
    setError(null);
    const t = setTimeout(
      () => void fetchInto(filter).catch((e) => setError(e instanceof Error ? e.message : 'Could not load listings.')),
      filter.query ? 250 : 0,
    );
    return () => clearTimeout(t);
    // filterKey(filter) covers every field of filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fetchInto]);

  // Load the other tab's main list in the background so the first switch is instant too.
  useEffect(() => {
    void fetchInto({ kind: 'lesson', categoryId: null, query: '' }).catch(() => undefined);
    void fetchInto({ kind: 'gear', categoryId: null, query: '' }).catch(() => undefined);
  }, [fetchInto]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      await fetchInto(filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load listings.');
    } finally {
      setIsRefreshing(false);
    }
  }, [filter, fetchInto]);

  // Blocking hides a seller's listings in the database view; drop every cached list and refetch.
  const firstBlockSync = useRef(true);
  useEffect(() => {
    if (firstBlockSync.current) {
      firstBlockSync.current = false;
      return;
    }
    setResults({});
    void fetchInto(filter).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedIds]);

  /** Applies a change to every cached list (a listing can sit in several: All, its category, a search). */
  const patchResults = useCallback((fn: (list: Listing[], key: string) => Listing[]) => {
    setResults((prev) => Object.fromEntries(Object.entries(prev).map(([k, list]) => [k, fn(list, k)])));
  }, []);

  // The mock repository has no views; filter on the client too.
  const visibleListings = useMemo(() => (current ?? []).filter((l) => !blockedIds.has(l.sellerId)), [current, blockedIds]);
  const isLoading = current === undefined && !error;

  const getListing = useCallback(async (id: string) => {
    const fresh = await repository.get(id);
    if (fresh) setCache((prev) => ({ ...prev, [id]: fresh }));
    return fresh;
  }, []);

  const createListing = useCallback(
    async (input: CreateListingInput, onProgress?: (done: number, total: number) => void) => {
      const listing = await repository.create(input, user, onProgress);
      setCache((prev) => ({ ...prev, [listing.id]: listing }));
      // New listings show at the top of their tab's All list and their category; searches refresh on their own.
      patchResults((list, k) => (k === filterKey({ kind: listing.kind, categoryId: null, query: '' }) || k === filterKey({ kind: listing.kind, categoryId: listing.categoryId, query: '' }) ? [listing, ...list] : list));
      return listing;
    },
    [user, patchResults],
  );

  const changeStatus = useCallback(async (id: string, action: ListingAction, buyerId: string | null = null) => {
    await repository.changeStatus(id, action, buyerId);
    const fresh = await repository.get(id);
    if (fresh) setCache((prev) => ({ ...prev, [id]: fresh }));
    // Browse only lists active and pending items.
    patchResults((prev) =>
      fresh && (fresh.status === 'active' || fresh.status === 'pending')
        ? prev.some((l) => l.id === id)
          ? prev.map((l) => (l.id === id ? fresh : l))
          : prev
        : prev.filter((l) => l.id !== id),
    );
    return fresh;
  }, [patchResults]);

  const loadMine = useCallback(() => repository.loadMine(user), [user]);
  const loadBySeller = useCallback((sellerId: string) => repository.loadBySeller(sellerId), []);
  const updateListing = useCallback(
    async (id: string, input: UpdateListingInput, onProgress?: (done: number, total: number) => void) => {
      const listing = await repository.update(id, input, user, onProgress);
      setCache((prev) => ({ ...prev, [id]: listing }));
      patchResults((prev) => prev.map((l) => (l.id === id ? listing : l)));
      return listing;
    },
    [user, patchResults],
  );
  const loadBuyers = useCallback((listingId: string) => repository.loadBuyers(listingId), []);
  const loadFavorites = useCallback(() => repository.loadFavorites(user), [user]);

  const toggleFavorite = useCallback(
    async (id: string) => {
      const wasFavorited = favoriteIds.has(id);
      haptics.tap();
      // Optimistic: the round trip is otherwise a visible delay on a tap that should feel instant.
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (wasFavorited) next.delete(id);
        else next.add(id);
        return next;
      });
      try {
        await repository.setFavorite(id, !wasFavorited, user);
      } catch {
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          if (wasFavorited) next.add(id);
          else next.delete(id);
          return next;
        });
      }
    },
    [favoriteIds, user],
  );

  const value = useMemo<ListingsContextValue>(
    () => ({
      categories,
      listings: visibleListings,
      filter,
      setFilter,
      isLoading,
      isRefreshing,
      error,
      refresh,
      peek: (id) => cache[id],
      getListing,
      createListing,
      updateListing,
      changeStatus,
      markSold: (id, buyerId) => changeStatus(id, 'sold', buyerId ?? null),
      remove: (id) => changeStatus(id, 'remove'),
      loadMine,
      loadBySeller,
      loadBuyers,
      favoriteIds,
      loadFavorites,
      toggleFavorite,
    }),
    [categories, visibleListings, filter, isLoading, isRefreshing, error, refresh, cache, getListing, createListing, updateListing, changeStatus, loadMine, loadBySeller, loadBuyers, favoriteIds, loadFavorites, toggleFavorite],
  );

  return <ListingsContext.Provider value={value}>{children}</ListingsContext.Provider>;
}

export function useListings(): ListingsContextValue {
  const ctx = useContext(ListingsContext);
  if (!ctx) throw new Error('useListings must be used within ListingsProvider');
  return ctx;
}

/** Price as shown on cards and the listing screen: "$25" for gear, "$60 / hour" for lessons. */
export function listingPriceText(listing: Pick<Listing, 'priceCents' | 'lesson'>): string {
  return listing.lesson ? lessonPriceText(listing.priceCents, listing.lesson.priceUnit, listing.lesson.sessions) : formatPrice(listing.priceCents);
}

export function formatPrice(cents: number): string {
  if (cents === 0) return 'Free';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}
