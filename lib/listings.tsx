import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
  MOCK_CATEGORIES,
  MOCK_LISTINGS,
  type Listing,
  type ListingCategory,
  type ListingCondition,
  type ListingStatus,
} from '@/lib/mock/listings';
import { useSafety } from '@/lib/safety';
import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export type { Listing, ListingCategory, ListingCondition, ListingStatus };
export { CONDITION_LABEL } from '@/lib/mock/listings';

/** Marketplace data layer: browse/search/filter, create with photos, mark sold. */

export interface ListingFilter {
  categoryId: string | null;
  query: string;
}

export interface CreateListingInput {
  categoryId: string;
  title: string;
  description: string;
  priceCents: number;
  condition: ListingCondition;
  locationText: string;
  /** Approximate pickup area; the database rounds these to ~1 km. */
  latitude: number | null;
  longitude: number | null;
  /** Local image URIs (from the picker) in display order. */
  imageUris: string[];
}

interface ListingsRepository {
  loadCategories(): Promise<ListingCategory[]>;
  search(filter: ListingFilter, user: SessionUser): Promise<Listing[]>;
  get(id: string): Promise<Listing | null>;
  create(input: CreateListingInput, user: SessionUser, onProgress?: (done: number, total: number) => void): Promise<Listing>;
  setStatus(id: string, status: ListingStatus): Promise<void>;
  loadFavoriteIds(user: SessionUser): Promise<Set<string>>;
  setFavorite(listingId: string, favorited: boolean, user: SessionUser): Promise<void>;
}

// ---------------------------------------------------------------------------
// Mock repository
// ---------------------------------------------------------------------------

function createMockRepository(): ListingsRepository {
  let listings = [...MOCK_LISTINGS];
  const favorites = new Set<string>();

  const matches = (l: Listing, filter: ListingFilter, user: SessionUser) => {
    if (l.status !== 'active' && l.sellerId !== user.id) return false;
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
        condition: input.condition,
        status: 'active',
        locationText: input.locationText.trim(),
        latitude: input.latitude === null ? null : Math.round(input.latitude * 100) / 100,
        longitude: input.longitude === null ? null : Math.round(input.longitude * 100) / 100,
        createdAt: new Date().toISOString(),
        imageUrls: input.imageUris,
      };
      listings = [listing, ...listings];
      return listing;
    },
    async setStatus(id, status) {
      listings = listings.map((l) => (l.id === id ? { ...l, status } : l));
    },
    async loadFavoriteIds() {
      return new Set(favorites);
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
  condition: ListingCondition;
  status: ListingStatus;
  location_text: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  cover_path: string | null;
  image_count: number;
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
    condition: r.condition,
    status: r.status,
    locationText: r.location_text,
    latitude: r.latitude,
    longitude: r.longitude,
    createdAt: r.created_at,
    imageUrls: (imagePaths ?? (r.cover_path ? [r.cover_path] : [])).map(publicUrl),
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
      let q = client.from('listing_cards').select('*').order('created_at', { ascending: false }).limit(100);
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
          condition: input.condition,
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
        const blob = await (await fetch(uri)).blob();
        const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${user.id}/${listingId}/${i}-${Date.now().toString(36)}.${ext}`;
        const { error: upErr } = await client.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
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
    async setStatus(id, status) {
      const { error } = await client.from('listings').update({ status }).eq('id', id);
      if (error) throw error;
    },
    async loadFavoriteIds(user) {
      const { data, error } = await client.from('listing_favorites').select('listing_id').eq('user_id', user.id);
      if (error) throw error;
      return new Set((data as { listing_id: string }[]).map((r) => r.listing_id));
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

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface ListingsContextValue {
  categories: ListingCategory[];
  listings: Listing[];
  filter: ListingFilter;
  setFilter: (filter: ListingFilter) => void;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Cached listing (from the feed or a prior fetch), for instant first render. */
  peek: (id: string) => Listing | undefined;
  /** Fresh fetch including all images. */
  getListing: (id: string) => Promise<Listing | null>;
  createListing: (input: CreateListingInput, onProgress?: (done: number, total: number) => void) => Promise<Listing>;
  markSold: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Listing ids the current user has saved. */
  favoriteIds: Set<string>;
  toggleFavorite: (id: string) => Promise<void>;
}

const ListingsContext = createContext<ListingsContextValue | null>(null);

export function ListingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const { blockedIds } = useSafety();
  const [categories, setCategories] = useState<ListingCategory[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [filter, setFilter] = useState<ListingFilter>({ categoryId: null, query: '' });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, Listing>>({});
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    repository.loadCategories().then(setCategories).catch(() => undefined);
  }, []);

  useEffect(() => {
    repository.loadFavoriteIds(user).then(setFavoriteIds).catch(() => undefined);
  }, [user]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const result = await repository.search(filter, user);
      setListings(result);
      setCache((prev) => ({ ...prev, ...Object.fromEntries(result.map((l) => [l.id, prev[l.id] ?? l])) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load listings.');
    } finally {
      setIsLoading(false);
    }
  }, [filter, user]);

  useEffect(() => {
    setIsLoading(true);
    const t = setTimeout(() => void refresh(), filter.query ? 250 : 0);
    return () => clearTimeout(t);
  }, [refresh, filter.query]);

  // Blocking hides a seller's listings in the database view; refetch after a change.
  const firstBlockSync = useRef(true);
  useEffect(() => {
    if (firstBlockSync.current) {
      firstBlockSync.current = false;
      return;
    }
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedIds]);

  // The mock repository has no views; filter on the client too.
  const visibleListings = useMemo(() => listings.filter((l) => !blockedIds.has(l.sellerId)), [listings, blockedIds]);

  const getListing = useCallback(async (id: string) => {
    const fresh = await repository.get(id);
    if (fresh) setCache((prev) => ({ ...prev, [id]: fresh }));
    return fresh;
  }, []);

  const createListing = useCallback(
    async (input: CreateListingInput, onProgress?: (done: number, total: number) => void) => {
      const listing = await repository.create(input, user, onProgress);
      setCache((prev) => ({ ...prev, [listing.id]: listing }));
      setListings((prev) => [listing, ...prev]);
      return listing;
    },
    [user],
  );

  const setStatus = useCallback(async (id: string, status: ListingStatus) => {
    await repository.setStatus(id, status);
    setCache((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id]!, status } } : prev));
    setListings((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
  }, []);

  const toggleFavorite = useCallback(
    async (id: string) => {
      const wasFavorited = favoriteIds.has(id);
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
      error,
      refresh,
      peek: (id) => cache[id],
      getListing,
      createListing,
      markSold: (id) => setStatus(id, 'sold'),
      remove: (id) => setStatus(id, 'removed'),
      favoriteIds,
      toggleFavorite,
    }),
    [categories, visibleListings, filter, isLoading, error, refresh, cache, getListing, createListing, setStatus, favoriteIds, toggleFavorite],
  );

  return <ListingsContext.Provider value={value}>{children}</ListingsContext.Provider>;
}

export function useListings(): ListingsContextValue {
  const ctx = useContext(ListingsContext);
  if (!ctx) throw new Error('useListings must be used within ListingsProvider');
  return ctx;
}

export function formatPrice(cents: number): string {
  if (cents === 0) return 'Free';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}
