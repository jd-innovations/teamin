import type { LessonDetails, ListingKind } from '@/lib/lessons';
import { MOCK_USER } from '@/lib/session';

/** Marketplace domain types, shaped to the Supabase listing_cards view. */

export type ListingCondition = 'new' | 'like_new' | 'good' | 'fair';
export type ListingStatus = 'active' | 'pending' | 'sold' | 'expired' | 'removed';

export interface ListingCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface Listing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerAvatarUrl: string | null;
  categoryId: string;
  categoryName: string;
  title: string;
  description: string;
  priceCents: number;
  /** Gear or a lesson (docs/lessons-design.md). Fixed after posting. */
  kind: ListingKind;
  /** Gear only; null for lessons. */
  condition: ListingCondition | null;
  /** Lessons only; null for gear. */
  lesson: LessonDetails | null;
  status: ListingStatus;
  locationText: string;
  /** Approximate pickup area (rounded to ~1 km); null when the seller gave none. */
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  /** When it drops out of browse unless renewed (30 days, renewable in the last 7). */
  expiresAt: string;
  renewCount: number;
  /** Who it sold to; only returned to the seller. */
  soldTo: string | null;
  /** Public image URLs, cover first. */
  imageUrls: string[];
  /** Storage paths matching imageUrls (the mock keeps local URIs). Used when editing photos. */
  imagePaths: string[];
}

/** Renewals allowed per listing; after that the seller posts it again. */
export const MAX_RENEWALS = 5;
export const RENEW_WINDOW_DAYS = 7;

export const CONDITION_LABEL: Record<ListingCondition, string> = {
  new: 'New',
  like_new: 'Like new',
  good: 'Good',
  fair: 'Fair',
};

export const MOCK_CATEGORIES: ListingCategory[] = [
  { id: 'soccer', name: 'Soccer', sortOrder: 10 },
  { id: 'basketball', name: 'Basketball', sortOrder: 20 },
  { id: 'baseball-softball', name: 'Baseball & Softball', sortOrder: 30 },
  { id: 'football', name: 'Football', sortOrder: 40 },
  { id: 'hockey', name: 'Hockey', sortOrder: 50 },
  { id: 'lacrosse', name: 'Lacrosse', sortOrder: 60 },
  { id: 'volleyball', name: 'Volleyball', sortOrder: 70 },
  { id: 'tennis-racquet', name: 'Tennis & Racquet', sortOrder: 80 },
  { id: 'swimming', name: 'Swimming', sortOrder: 90 },
  { id: 'running-track', name: 'Running & Track', sortOrder: 100 },
  { id: 'cycling', name: 'Cycling', sortOrder: 110 },
  { id: 'fitness', name: 'Fitness & Training', sortOrder: 120 },
  { id: 'other', name: 'Other equipment', sortOrder: 999 },
];

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

export const MOCK_LISTINGS: Listing[] = [
  {
    id: 'l-001',
    sellerId: 'u-dana',
    sellerName: 'Dana Whitfield',
    sellerAvatarUrl: null,
    categoryId: 'soccer',
    categoryName: 'Soccer',
    title: 'Youth soccer cleats, size 4',
    description: 'Adidas Predator, worn one season. Studs in great shape. Outgrown, not worn out.',
    priceCents: 2500,
    condition: 'good',
    kind: 'gear',
    lesson: null,
    status: 'active',
    locationText: 'South Austin',
    latitude: 30.22,
    longitude: -97.78,
    createdAt: daysAgo(1),
    expiresAt: daysAgo(1 - 30),
    renewCount: 0,
    soldTo: null,
    imageUrls: [],
    imagePaths: [],
  },
  {
    id: 'l-002',
    sellerId: 'u-marcus',
    sellerName: 'Marcus Hill',
    sellerAvatarUrl: null,
    categoryId: 'basketball',
    categoryName: 'Basketball',
    title: 'Indoor/outdoor basketball, size 7',
    description: 'Wilson Evolution. Barely used indoors. Holds air fine.',
    priceCents: 3000,
    condition: 'like_new',
    kind: 'gear',
    lesson: null,
    status: 'active',
    locationText: 'North Austin',
    latitude: 30.4,
    longitude: -97.72,
    createdAt: daysAgo(3),
    expiresAt: daysAgo(3 - 30),
    renewCount: 0,
    soldTo: null,
    imageUrls: [],
    imagePaths: [],
  },
  {
    id: 'l-003',
    sellerId: MOCK_USER.id,
    sellerName: MOCK_USER.displayName,
    sellerAvatarUrl: null,
    categoryId: 'soccer',
    categoryName: 'Soccer',
    title: 'Pop-up training goals (pair)',
    description: 'Two 4ft pop-up goals with carry bag and stakes. Used for backyard drills.',
    priceCents: 4000,
    condition: 'good',
    kind: 'gear',
    lesson: null,
    status: 'active',
    locationText: 'Riverside',
    latitude: 30.24,
    longitude: -97.73,
    createdAt: daysAgo(6),
    expiresAt: daysAgo(6 - 30),
    renewCount: 0,
    soldTo: null,
    imageUrls: [],
    imagePaths: [],
  },
  {
    id: 'l-004',
    sellerId: 'u-priya',
    sellerName: 'Priya Raman',
    sellerAvatarUrl: null,
    categoryId: 'swimming',
    categoryName: 'Swimming',
    title: 'Kickboard and pull buoy set',
    description: 'Speedo kickboard plus TYR pull buoy. Clean, no cracks.',
    priceCents: 1500,
    condition: 'good',
    kind: 'gear',
    lesson: null,
    status: 'active',
    locationText: 'Lakeview',
    latitude: 30.33,
    longitude: -97.78,
    createdAt: daysAgo(10),
    expiresAt: daysAgo(10 - 30),
    renewCount: 0,
    soldTo: null,
    imageUrls: [],
    imagePaths: [],
  },
  {
    id: 'l-lesson-1',
    sellerId: 'u-dana',
    sellerName: 'Dana Whitfield',
    sellerAvatarUrl: null,
    categoryId: 'soccer',
    categoryName: 'Soccer',
    title: 'Youth soccer skills sessions',
    description: 'Former college player. Footwork, first touch and finishing for ages 8 to 14. Parents welcome to watch.',
    priceCents: 4000,
    kind: 'lesson',
    condition: null,
    lesson: { format: 'small_group', minutes: 60, priceUnit: 'session', sessions: null, levels: ['beginner', 'intermediate'], mode: 'in_person', availability: 'Saturday mornings' },
    status: 'active',
    expiresAt: new Date(Date.now() + 25 * 86_400_000).toISOString(),
    renewCount: 0,
    soldTo: null,
    locationText: 'Zilker Park fields',
    latitude: null,
    longitude: null,
    createdAt: daysAgo(1),
    imageUrls: [],
    imagePaths: [],
  },
];
