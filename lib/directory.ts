import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useCallback, useEffect, useState } from 'react';

/**
 * User directory (docs/directory-design.md). Opt-in, adults only. Your own
 * entry is private to you; other people only come back from search_directory,
 * which applies listing, 18+, ban and block rules on the server. Areas are
 * rounded to ~1 km by the database and drawn as areas, never pins.
 */

export const SPORTS = [
  'Baseball & Softball',
  'Basketball',
  'Cycling',
  'Fitness & Training',
  'Football',
  'Hockey',
  'Lacrosse',
  'Pickleball',
  'Running & Track',
  'Soccer',
  'Swimming',
  'Tennis',
  'Volleyball',
  'Other',
] as const;
export type Sport = (typeof SPORTS)[number];

export const SKILLS = ['beginner', 'intermediate', 'advanced', 'competitive'] as const;
export type Skill = (typeof SKILLS)[number];
export const SKILL_LABEL: Record<Skill, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', competitive: 'Competitive' };

export const ROLES = ['player', 'coach', 'organizer', 'parent'] as const;
export type DirectoryRole = (typeof ROLES)[number];
export const ROLE_LABEL: Record<DirectoryRole, string> = { player: 'Player', coach: 'Coach', organizer: 'Organizer', parent: 'Parent' };

/** Distance filter options, in miles. */
export const DISTANCES_MI = [5, 10, 25, 50] as const;
export const KM_PER_MILE = 1.609344;

export interface SportSkill {
  sport: Sport;
  skill: Skill;
}

export interface MyDirectoryProfile {
  listed: boolean;
  adultConfirmed: boolean;
  role: DirectoryRole;
  bio: string;
  areaName: string;
  latitude: number | null;
  longitude: number | null;
  sports: SportSkill[];
}

export interface DirectoryPerson {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: DirectoryRole;
  bio: string;
  areaName: string;
  latitude: number | null;
  longitude: number | null;
  sports: SportSkill[];
  /** Kilometres from the search origin (rounded areas), when one was given. */
  distanceKm: number | null;
}

export interface DirectoryFilter {
  query: string;
  sport: Sport | null;
  skill: Skill | null;
  role: DirectoryRole | null;
  /** Miles; needs an origin. */
  maxMiles: number | null;
}

export interface Origin {
  latitude: number;
  longitude: number;
}

const EMPTY_PROFILE: MyDirectoryProfile = {
  listed: false,
  adultConfirmed: false,
  role: 'player',
  bio: '',
  areaName: '',
  latitude: null,
  longitude: null,
  sports: [],
};

/** Set when a moderator hid your entry from search. */
export interface DirectoryModeration {
  hiddenAt: string;
  reason: string;
}

interface Repository {
  loadModeration(userId: string): Promise<DirectoryModeration | null>;
  loadMine(userId: string): Promise<MyDirectoryProfile>;
  saveMine(userId: string, profile: MyDirectoryProfile): Promise<MyDirectoryProfile>;
  search(filter: DirectoryFilter, origin: Origin | null, limit: number): Promise<DirectoryPerson[]>;
}

// ---------------------------------------------------------------------------
// Mock (no Supabase configured)
// ---------------------------------------------------------------------------

const MOCK_PEOPLE: DirectoryPerson[] = [
  { userId: 'u-dana', displayName: 'Dana Whitfield', avatarUrl: null, role: 'coach', bio: 'U12 soccer coach. Always looking for scrimmage partners.', areaName: 'South Austin', latitude: 30.23, longitude: -97.77, sports: [{ sport: 'Soccer', skill: 'advanced' }], distanceKm: null },
  { userId: 'u-marcus', displayName: 'Marcus Hill', avatarUrl: null, role: 'organizer', bio: 'Runs Thursday night pickup.', areaName: 'East Austin', latitude: 30.26, longitude: -97.72, sports: [{ sport: 'Basketball', skill: 'intermediate' }], distanceKm: null },
  { userId: 'u-priya', displayName: 'Priya Natarajan', avatarUrl: null, role: 'player', bio: 'Masters swimmer, open to lane-sharing.', areaName: 'Mueller', latitude: 30.3, longitude: -97.71, sports: [{ sport: 'Swimming', skill: 'competitive' }, { sport: 'Running & Track', skill: 'intermediate' }], distanceKm: null },
];

function haversineKm(a: Origin, b: Origin): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

function createMockRepository(): Repository {
  let mine = { ...EMPTY_PROFILE };
  return {
    async loadModeration() {
      return null;
    },
    async loadMine() {
      return mine;
    },
    async saveMine(_userId, profile) {
      mine = { ...profile };
      return mine;
    },
    async search(filter, origin) {
      const q = filter.query.trim().toLowerCase();
      return MOCK_PEOPLE.map((p) => ({ ...p, distanceKm: origin && p.latitude !== null && p.longitude !== null ? haversineKm(origin, { latitude: p.latitude, longitude: p.longitude }) : null }))
        .filter((p) => !q || p.displayName.toLowerCase().includes(q))
        .filter((p) => !filter.role || p.role === filter.role)
        .filter((p) => !filter.sport || p.sports.some((s) => s.sport === filter.sport && (!filter.skill || s.skill === filter.skill)))
        .filter((p) => filter.sport || !filter.skill || p.sports.some((s) => s.skill === filter.skill))
        .filter((p) => !filter.maxMiles || (p.distanceKm !== null && p.distanceKm <= filter.maxMiles * KM_PER_MILE))
        .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.displayName.localeCompare(b.displayName));
    },
  };
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

interface MineRow {
  listed: boolean;
  adult_confirmed_at: string | null;
  role: DirectoryRole;
  bio: string;
  area_name: string;
  latitude: number | null;
  longitude: number | null;
  sports: SportSkill[];
}

interface PersonRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  role: DirectoryRole;
  bio: string;
  area_name: string;
  latitude: number | null;
  longitude: number | null;
  sports: SportSkill[];
  distance_km: number | string | null;
}

const toMine = (r: MineRow | null): MyDirectoryProfile =>
  r
    ? {
        listed: r.listed,
        adultConfirmed: r.adult_confirmed_at !== null,
        role: r.role,
        bio: r.bio,
        areaName: r.area_name,
        latitude: r.latitude,
        longitude: r.longitude,
        sports: r.sports ?? [],
      }
    : { ...EMPTY_PROFILE };

function createSupabaseRepository(client: NonNullable<typeof supabase>): Repository {
  const columns = 'listed, adult_confirmed_at, role, bio, area_name, latitude, longitude, sports';
  return {
    async loadModeration(userId) {
      const { data, error } = await client.from('directory_moderation').select('hidden_at, reason').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      const row = data as { hidden_at: string | null; reason: string } | null;
      return row?.hidden_at ? { hiddenAt: row.hidden_at, reason: row.reason } : null;
    },
    async loadMine(userId) {
      const { data, error } = await client.from('directory_profiles').select(columns).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return toMine(data as MineRow | null);
    },
    async saveMine(userId, p) {
      const { data, error } = await client
        .from('directory_profiles')
        .upsert({
          user_id: userId,
          listed: p.listed,
          // The server stamps the time; any non-null value means "confirmed".
          adult_confirmed_at: p.adultConfirmed ? new Date().toISOString() : null,
          role: p.role,
          bio: p.bio,
          area_name: p.areaName,
          latitude: p.latitude,
          longitude: p.longitude,
          sports: p.sports,
        })
        .select(columns)
        .single();
      if (error) throw error;
      return toMine(data as MineRow);
    },
    async search(filter, origin, limit) {
      const { data, error } = await client.rpc('search_directory', {
        p_query: filter.query.trim() || null,
        p_sport: filter.sport,
        p_skill: filter.skill,
        p_role: filter.role,
        p_latitude: origin?.latitude ?? null,
        p_longitude: origin?.longitude ?? null,
        p_max_km: filter.maxMiles && origin ? filter.maxMiles * KM_PER_MILE : null,
        p_limit: limit,
      });
      if (error) throw error;
      return (data as PersonRow[]).map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        role: r.role,
        bio: r.bio,
        areaName: r.area_name,
        latitude: r.latitude,
        longitude: r.longitude,
        sports: r.sports ?? [],
        distanceKm: r.distance_km === null ? null : Number(r.distance_km),
      }));
    },
  };
}

const repository: Repository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

// People from the latest search, so the profile screen can open without another round trip.
const seen = new Map<string, DirectoryPerson>();
export const directoryPerson = (userId: string): DirectoryPerson | undefined => seen.get(userId);

export async function searchDirectory(filter: DirectoryFilter, origin: Origin | null, limit = 50): Promise<DirectoryPerson[]> {
  const people = await repository.search(filter, origin, limit);
  people.forEach((p) => seen.set(p.userId, p));
  return people;
}

/** Miles, rounded for display ("0.6 mi", "12 mi"). */
export function formatMiles(km: number): string {
  const mi = km / KM_PER_MILE;
  return mi < 10 ? `${Math.max(mi, 0.1).toFixed(1)} mi` : `${Math.round(mi)} mi`;
}

/** Your own directory entry: load once, save explicitly. */
export function useMyDirectoryProfile(): {
  profile: MyDirectoryProfile | null;
  moderation: DirectoryModeration | null;
  error: string | null;
  save: (next: MyDirectoryProfile) => Promise<void>;
} {
  const { user } = useSession();
  const [profile, setProfile] = useState<MyDirectoryProfile | null>(null);
  const [moderation, setModeration] = useState<DirectoryModeration | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    repository
      .loadMine(user.id)
      .then((p) => active && setProfile(p))
      .catch(() => active && setError('Could not load your directory profile.'));
    repository
      .loadModeration(user.id)
      .then((m) => active && setModeration(m))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user.id]);

  const save = useCallback(
    async (next: MyDirectoryProfile) => {
      const stored = await repository.saveMine(user.id, next);
      setProfile(stored);
    },
    [user.id],
  );

  return { profile, moderation, error, save };
}
