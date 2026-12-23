import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { MOCK_GROUPS, MOCK_MEMBERS, type Group, type GroupMember, type GroupRole } from '@/lib/mock/groups';
import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { moderationErrorText } from '@/lib/moderation';

export type { Group, GroupMember, GroupRole };

/**
 * Groups data layer.
 *
 * The provider keeps a client-side cache of the user's groups and their
 * rosters and exposes synchronous readers plus async mutations. Data comes
 * from a repository: Supabase when EXPO_PUBLIC_SUPABASE_* is configured,
 * otherwise an in-memory mock so the app runs on a fresh clone.
 */

export interface GroupWithMembership extends Group {
  memberCount: number;
  /** The current user's role, or null if they are not a member. */
  myRole: GroupRole | null;
}

export interface GroupLocationInput {
  locationName: string;
  latitude: number | null;
  longitude: number | null;
}

export interface GroupDetailsInput {
  name: string;
  sport: string;
  description: string;
}

export interface CreateGroupInput extends GroupLocationInput, GroupDetailsInput {}

/** Text limits, matching the check constraints on public.groups. */
export const GROUP_LIMITS = { nameMin: 2, name: 80, sport: 40, description: 1000 } as const;

export type JoinResult =
  | { ok: true; group: Group; members: GroupMember[] }
  | { ok: false; reason: 'not_found' | 'already_member' | 'rate_limited' }
  /** The team approves members: a request was sent (or one is already waiting). */
  | { ok: false; reason: 'requested' | 'already_requested'; groupId: string; groupName: string };

interface GroupsContextValue {
  /** Groups the current user belongs to, newest first. */
  myGroups: GroupWithMembership[];
  isLoading: boolean;
  /** Whose data is loaded (user id), so launch can wait for the signed-in person's first load. */
  loadedUserId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  getGroup: (id: string) => GroupWithMembership | undefined;
  getMembers: (groupId: string) => GroupMember[];
  createGroup: (input: CreateGroupInput) => Promise<Group>;
  joinByCode: (code: string) => Promise<JoinResult>;
  setCoverImage: (groupId: string, url: string) => Promise<Group>;
  /** Group admins only (enforced by RLS): name, sport and description. */
  updateDetails: (groupId: string, details: GroupDetailsInput) => Promise<Group>;
  /** Group admins only (enforced by RLS). Empty name + null coordinates clears it. */
  setLocation: (groupId: string, location: GroupLocationInput) => Promise<Group>;
  /** Group admins only (set_group_member_role): make a non-admin a member, co-manager or admin. */
  setMemberRole: (groupId: string, userId: string, role: GroupRole) => Promise<void>;
  /** Group admins only (remove_group_member): take a non-admin out of the group. */
  removeMember: (groupId: string, userId: string) => Promise<void>;
  /** Leave a group (leave_group). Refused for the last admin (P0011) and the last member (P0012). */
  leaveGroup: (groupId: string) => Promise<void>;
  /** Group admins only (RLS): delete the group and everything in it. */
  deleteGroup: (groupId: string) => Promise<void>;
  /** Group admins only (enforced by the RPC): replace the join code; old links stop working. */
  regenerateJoinCode: (groupId: string) => Promise<string>;
  /** Group admins only (set_join_code): a chosen code. 'taken' if another team has it. */
  setJoinCode: (groupId: string, code: string) => Promise<'ok' | 'taken'>;
  /** Group admins only (set_group_approval): "Approve new members". */
  setApproveMembers: (groupId: string, on: boolean) => Promise<void>;
  /** Admins and co-managers (set_group_auto_remind): automatic reminders for people who haven't answered. */
  setAutoRemind: (groupId: string, on: boolean) => Promise<void>;
}

const ROLE_ORDER: Record<GroupRole, number> = { admin: 0, manager: 1, member: 2 };

const GroupsContext = createContext<GroupsContextValue | null>(null);

export function normalizeJoinCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ---------------------------------------------------------------------------
// Repository interface + implementations
// ---------------------------------------------------------------------------

interface Snapshot {
  groups: Group[];
  members: GroupMember[];
}

interface GroupsRepository {
  loadMine(user: SessionUser): Promise<Snapshot>;
  create(input: CreateGroupInput, user: SessionUser): Promise<{ group: Group; members: GroupMember[] }>;
  join(code: string, user: SessionUser): Promise<JoinResult>;
  setCoverImage(groupId: string, url: string): Promise<Group>;
  updateDetails(groupId: string, details: GroupDetailsInput): Promise<Group>;
  setLocation(groupId: string, location: GroupLocationInput): Promise<Group>;
  setMemberRole(groupId: string, userId: string, role: GroupRole): Promise<void>;
  removeMember(groupId: string, userId: string): Promise<void>;
  leaveGroup(groupId: string, userId: string): Promise<void>;
  deleteGroup(groupId: string): Promise<void>;
  regenerateJoinCode(groupId: string): Promise<string>;
  setJoinCode(groupId: string, code: string): Promise<'ok' | 'taken'>;
  setApproveMembers(groupId: string, on: boolean): Promise<void>;
  setAutoRemind(groupId: string, on: boolean): Promise<void>;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity

function createMockRepository(): GroupsRepository {
  // Module-level state so it survives provider remounts during a session.
  let groups: Group[] = [...MOCK_GROUPS];
  let members: GroupMember[] = [...MOCK_MEMBERS];

  const generateJoinCode = () => {
    const existing = new Set(groups.map((g) => g.joinCode));
    let code = '';
    do {
      code = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
    } while (existing.has(code));
    return code;
  };

  return {
    async loadMine(user) {
      const mine = new Set(members.filter((m) => m.userId === user.id).map((m) => m.groupId));
      return {
        groups: groups.filter((g) => mine.has(g.id)),
        members: members.filter((m) => mine.has(m.groupId)),
      };
    },
    async create(input, user) {
      const now = new Date().toISOString();
      const group: Group = {
        id: `g-${Date.now().toString(36)}`,
        name: input.name.trim(),
        sport: input.sport.trim(),
        description: input.description.trim(),
        joinCode: generateJoinCode(),
        createdBy: user.id,
        createdAt: now,
        coverImageUrl: null,
        locationName: input.locationName.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
      };
      const admin: GroupMember = {
        groupId: group.id,
        userId: user.id,
        displayName: user.displayName,
        role: 'admin',
        joinedAt: now,
        avatarUrl: user.avatarUrl,
      };
      groups = [group, ...groups];
      members = [...members, admin];
      return { group, members: [admin] };
    },
    async join(code, user) {
      const group = groups.find((g) => g.joinCode === normalizeJoinCode(code));
      if (!group) return { ok: false, reason: 'not_found' };
      if (members.some((m) => m.groupId === group.id && m.userId === user.id)) {
        return { ok: false, reason: 'already_member' };
      }
      const me: GroupMember = {
        groupId: group.id,
        userId: user.id,
        displayName: user.displayName,
        role: 'member',
        joinedAt: new Date().toISOString(),
        avatarUrl: user.avatarUrl,
      };
      members = [...members, me];
      return { ok: true, group, members: members.filter((m) => m.groupId === group.id) };
    },
    async setCoverImage(groupId, url) {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Group not found');
      const updated: Group = { ...group, coverImageUrl: url };
      groups = groups.map((g) => (g.id === groupId ? updated : g));
      return updated;
    },
    async updateDetails(groupId, details) {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Group not found');
      const updated: Group = { ...group, name: details.name.trim(), sport: details.sport.trim(), description: details.description.trim() };
      groups = groups.map((g) => (g.id === groupId ? updated : g));
      return updated;
    },
    async setLocation(groupId, location) {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Group not found');
      const updated: Group = { ...group, locationName: location.locationName.trim(), latitude: location.latitude, longitude: location.longitude };
      groups = groups.map((g) => (g.id === groupId ? updated : g));
      return updated;
    },
    async setMemberRole(groupId, userId, role) {
      members = members.map((m) => (m.groupId === groupId && m.userId === userId ? { ...m, role } : m));
    },
    async removeMember(groupId, userId) {
      members = members.filter((m) => !(m.groupId === groupId && m.userId === userId));
    },
    async leaveGroup(groupId, userId) {
      const roster = members.filter((m) => m.groupId === groupId);
      const me = roster.find((m) => m.userId === userId);
      const others = roster.filter((m) => m.userId !== userId);
      if (others.length === 0) throw Object.assign(new Error('last_member'), { code: 'P0012' });
      if (me?.role === 'admin' && !others.some((m) => m.role === 'admin')) throw Object.assign(new Error('last_admin'), { code: 'P0011' });
      members = members.filter((m) => !(m.groupId === groupId && m.userId === userId));
    },
    async deleteGroup(groupId) {
      groups = groups.filter((g) => g.id !== groupId);
      members = members.filter((m) => m.groupId !== groupId);
    },
    async regenerateJoinCode(groupId) {
      const joinCode = generateJoinCode();
      groups = groups.map((g) => (g.id === groupId ? { ...g, joinCode } : g));
      return joinCode;
    },
    async setJoinCode(groupId, code) {
      const joinCode = normalizeJoinCode(code);
      if (groups.some((g) => g.id !== groupId && g.joinCode === joinCode)) return 'taken';
      groups = groups.map((g) => (g.id === groupId ? { ...g, joinCode } : g));
      return 'ok';
    },
    async setApproveMembers(groupId, on) {
      groups = groups.map((g) => (g.id === groupId ? { ...g, approveMembers: on } : g));
    },
    async setAutoRemind(groupId, on) {
      groups = groups.map((g) => (g.id === groupId ? { ...g, autoRemind: on } : g));
    },
  };
}

// Row shapes as returned by Supabase (snake_case).
interface GroupRow {
  id: string;
  name: string;
  sport: string;
  description: string;
  join_code: string;
  created_by: string;
  created_at: string;
  cover_image_url: string | null;
  // Absent from join_group_by_code's result, so the join path re-reads the row.
  location_name?: string;
  latitude?: number | null;
  longitude?: number | null;
  approve_members?: boolean;
  auto_remind?: boolean;
}

interface RosterRow {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
  display_name: string;
  avatar_url: string | null;
}

const toGroup = (r: GroupRow): Group => ({
  id: r.id,
  name: r.name,
  sport: r.sport,
  description: r.description,
  joinCode: r.join_code,
  createdBy: r.created_by,
  createdAt: r.created_at,
  coverImageUrl: r.cover_image_url,
  locationName: r.location_name ?? '',
  latitude: r.latitude ?? null,
  longitude: r.longitude ?? null,
  approveMembers: r.approve_members ?? false,
  autoRemind: r.auto_remind ?? false,
});

const toMember = (r: RosterRow): GroupMember => ({
  groupId: r.group_id,
  userId: r.user_id,
  role: r.role,
  joinedAt: r.joined_at,
  displayName: r.display_name,
  avatarUrl: r.avatar_url,
});

function createSupabaseRepository(client: NonNullable<typeof supabase>): GroupsRepository {
  async function loadRoster(groupIds: string[]): Promise<GroupMember[]> {
    if (groupIds.length === 0) return [];
    const { data, error } = await client.from('group_roster').select('*').in('group_id', groupIds);
    if (error) throw error;
    return (data as RosterRow[]).map(toMember);
  }

  return {
    async loadMine() {
      // RLS already limits groups to ones the current user belongs to.
      const { data, error } = await client.from('groups').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      const groups = (data as GroupRow[]).map(toGroup);
      const members = await loadRoster(groups.map((g) => g.id));
      return { groups, members };
    },
    async create(input, user) {
      const { data, error } = await client
        .from('groups')
        .insert({
          name: input.name.trim(),
          sport: input.sport.trim(),
          description: input.description.trim(),
          location_name: input.locationName.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
          created_by: user.id,
        })
        .select('*')
        .single();
      if (error) throw error;
      const group = toGroup(data as GroupRow);
      const members = await loadRoster([group.id]);
      return { group, members };
    },
    async join(code) {
      const { data, error } = await client.rpc('join_group_with_code', { p_code: normalizeJoinCode(code) });
      if (error) {
        if (error.code === '54000' && error.message.includes('request_limit')) throw error;
        if (error.code === '54000') return { ok: false, reason: 'rate_limited' };
        throw error;
      }
      const row = (data as { status: string; group_id: string | null; group_name: string | null }[])[0];
      if (!row || row.status === 'not_found' || !row.group_id) return { ok: false, reason: 'not_found' };
      if (row.status === 'already_member') return { ok: false, reason: 'already_member' };
      if (row.status === 'requested' || row.status === 'already_requested') {
        return { ok: false, reason: row.status, groupId: row.group_id, groupName: row.group_name ?? 'the team' };
      }
      // Joined: now a member, read the full row.
      const { data: full, error: readError } = await client.from('groups').select('*').eq('id', row.group_id).single();
      if (readError) throw readError;
      const group = toGroup(full as GroupRow);
      const members = await loadRoster([group.id]);
      return { ok: true, group, members };
    },
    async setCoverImage(groupId, url) {
      const { data, error } = await client.from('groups').update({ cover_image_url: url }).eq('id', groupId).select('*').single();
      if (error) throw error;
      return toGroup(data as GroupRow);
    },
    async updateDetails(groupId, details) {
      const { data, error } = await client
        .from('groups')
        .update({ name: details.name.trim(), sport: details.sport.trim(), description: details.description.trim() })
        .eq('id', groupId)
        .select('*')
        .single();
      if (error) throw error;
      return toGroup(data as GroupRow);
    },
    async setLocation(groupId, location) {
      const { data, error } = await client
        .from('groups')
        .update({ location_name: location.locationName.trim(), latitude: location.latitude, longitude: location.longitude })
        .eq('id', groupId)
        .select('*')
        .single();
      if (error) throw error;
      return toGroup(data as GroupRow);
    },
    async setMemberRole(groupId, userId, role) {
      const { error } = await client.rpc('set_group_member_role', { p_group: groupId, p_user: userId, p_role: role });
      if (error) throw error;
    },
    async removeMember(groupId, userId) {
      const { error } = await client.rpc('remove_group_member', { p_group: groupId, p_user: userId });
      if (error) throw error;
    },
    async leaveGroup(groupId) {
      const { error } = await client.rpc('leave_group', { p_group: groupId });
      if (error) throw error;
    },
    async deleteGroup(groupId) {
      // RLS lets only the group's admins delete it; zero rows back means it wasn't allowed.
      const { data, error } = await client.from('groups').delete().eq('id', groupId).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw Object.assign(new Error('not_allowed'), { code: '42501' });
    },
    async regenerateJoinCode(groupId) {
      const { data, error } = await client.rpc('regenerate_join_code', { p_group: groupId });
      if (error) throw error;
      return data as string;
    },
    async setJoinCode(groupId, code) {
      const { data, error } = await client.rpc('set_join_code', { p_group: groupId, p_code: normalizeJoinCode(code) });
      if (error) throw error;
      return data === 'taken' ? 'taken' : 'ok';
    },
    async setApproveMembers(groupId, on) {
      const { error } = await client.rpc('set_group_approval', { p_group: groupId, p_on: on });
      if (error) throw error;
    },
    async setAutoRemind(groupId, on) {
      const { error } = await client.rpc('set_group_auto_remind', { p_group: groupId, p_on: on });
      if (error) throw error;
    },
  };
}

const repository: GroupsRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function GroupsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const snapshot = await repository.loadMine(user);
      setGroups(snapshot.groups);
      setMembers(snapshot.members);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load groups.');
    } finally {
      setIsLoading(false);
      setLoadedUserId(user.id);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const withMembership = useCallback(
    (group: Group): GroupWithMembership => {
      const groupMembers = members.filter((m) => m.groupId === group.id);
      const mine = groupMembers.find((m) => m.userId === user.id);
      return { ...group, memberCount: groupMembers.length, myRole: mine?.role ?? null };
    },
    [members, user.id],
  );

  const myGroups = useMemo(
    () =>
      groups
        .map(withMembership)
        .filter((g) => g.myRole !== null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [groups, withMembership],
  );

  const getGroup = useCallback(
    (id: string) => {
      const group = groups.find((g) => g.id === id);
      return group ? withMembership(group) : undefined;
    },
    [groups, withMembership],
  );

  const getMembers = useCallback(
    (groupId: string) =>
      members
        .filter((m) => m.groupId === groupId)
        // Admins, then co-managers, then members; by join date within each.
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.joinedAt.localeCompare(b.joinedAt)),
    [members],
  );

  /** Merge a group and its roster into the cache, replacing any prior roster for it. */
  const upsert = useCallback((group: Group, roster: GroupMember[]) => {
    setGroups((prev) => [group, ...prev.filter((g) => g.id !== group.id)]);
    setMembers((prev) => [...prev.filter((m) => m.groupId !== group.id), ...roster]);
  }, []);

  const createGroup = useCallback(
    async (input: CreateGroupInput): Promise<Group> => {
      const result = await repository.create(input, user);
      upsert(result.group, result.members);
      return result.group;
    },
    [user, upsert],
  );

  const setCoverImage = useCallback(async (groupId: string, url: string): Promise<Group> => {
    const updated = await repository.setCoverImage(groupId, url);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? updated : g)));
    return updated;
  }, []);

  const updateDetails = useCallback(async (groupId: string, details: GroupDetailsInput): Promise<Group> => {
    const updated = await repository.updateDetails(groupId, details);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? updated : g)));
    return updated;
  }, []);

  const setLocation = useCallback(async (groupId: string, location: GroupLocationInput): Promise<Group> => {
    const updated = await repository.setLocation(groupId, location);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? updated : g)));
    return updated;
  }, []);

  const setMemberRole = useCallback(async (groupId: string, userId: string, role: GroupRole) => {
    await repository.setMemberRole(groupId, userId, role);
    setMembers((prev) => prev.map((m) => (m.groupId === groupId && m.userId === userId ? { ...m, role } : m)));
  }, []);

  const removeMember = useCallback(async (groupId: string, userId: string) => {
    await repository.removeMember(groupId, userId);
    setMembers((prev) => prev.filter((m) => !(m.groupId === groupId && m.userId === userId)));
  }, []);

  const forget = useCallback((groupId: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setMembers((prev) => prev.filter((m) => m.groupId !== groupId));
  }, []);

  const leaveGroup = useCallback(
    async (groupId: string) => {
      await repository.leaveGroup(groupId, user.id);
      forget(groupId);
    },
    [user.id, forget],
  );

  const deleteGroup = useCallback(
    async (groupId: string) => {
      await repository.deleteGroup(groupId);
      forget(groupId);
    },
    [forget],
  );

  const regenerateJoinCode = useCallback(async (groupId: string): Promise<string> => {
    const joinCode = await repository.regenerateJoinCode(groupId);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, joinCode } : g)));
    return joinCode;
  }, []);

  const setJoinCode = useCallback(async (groupId: string, code: string): Promise<'ok' | 'taken'> => {
    const result = await repository.setJoinCode(groupId, code);
    if (result === 'ok') {
      const joinCode = normalizeJoinCode(code);
      setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, joinCode } : g)));
    }
    return result;
  }, []);

  const setApproveMembers = useCallback(async (groupId: string, on: boolean): Promise<void> => {
    await repository.setApproveMembers(groupId, on);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, approveMembers: on } : g)));
  }, []);

  const setAutoRemind = useCallback(async (groupId: string, on: boolean): Promise<void> => {
    await repository.setAutoRemind(groupId, on);
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, autoRemind: on } : g)));
  }, []);

  const joinByCode = useCallback(
    async (code: string): Promise<JoinResult> => {
      const result = await repository.join(code, user);
      if (result.ok) upsert(result.group, result.members);
      return result;
    },
    [user, upsert],
  );

  const value = useMemo<GroupsContextValue>(
    () => ({ myGroups, isLoading, loadedUserId, error, refresh, getGroup, getMembers, createGroup, joinByCode, setCoverImage, updateDetails, setLocation, setMemberRole, removeMember, leaveGroup, deleteGroup, regenerateJoinCode, setJoinCode, setApproveMembers, setAutoRemind }),
    [myGroups, isLoading, loadedUserId, error, refresh, getGroup, getMembers, createGroup, joinByCode, setCoverImage, updateDetails, setLocation, setMemberRole, removeMember, leaveGroup, deleteGroup, regenerateJoinCode, setJoinCode, setApproveMembers, setAutoRemind],
  );

  return <GroupsContext.Provider value={value}>{children}</GroupsContext.Provider>;
}

export function useGroups(): GroupsContextValue {
  const ctx = useContext(GroupsContext);
  if (!ctx) throw new Error('useGroups must be used within GroupsProvider');
  return ctx;
}

/** User-facing text for leave / remove / role / delete failures. */
export function membershipErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const err = e as { code?: string; message?: string } | null;
  const msg = err?.message ?? '';
  if (msg.includes('last_admin')) return "You're the only admin. Make someone else an admin first: tap them in the member list.";
  if (msg.includes('last_member')) return "You're the last member. Delete the group instead.";
  if (msg.includes('cannot_remove_admin') || msg.includes('cannot_change_admin')) return "Admins can't be removed or changed.";
  if (msg.includes('not_member')) return 'They are no longer in this group.';
  if (msg.includes('account_banned')) return 'Your account is suspended.';
  if (err?.code === '42501' || msg.includes('not_allowed')) return "You don't have permission to do that.";
  return 'Something went wrong. Check your connection and try again.';
}
