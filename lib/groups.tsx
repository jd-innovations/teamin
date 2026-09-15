import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { MOCK_GROUPS, MOCK_MEMBERS, type Group, type GroupMember, type GroupRole } from '@/lib/mock/groups';
import { useSession } from '@/lib/session';

export type { Group, GroupMember, GroupRole };

/**
 * Groups data layer. Currently an in-memory store seeded with mock data so
 * the UI is fully interactive; the backend half of Phase 2 swaps the
 * implementation of this provider for Supabase queries without changing the
 * hook signatures below.
 */

export interface GroupWithMembership extends Group {
  memberCount: number;
  /** The current user's role, or null if they are not a member. */
  myRole: GroupRole | null;
}

export interface CreateGroupInput {
  name: string;
  sport: string;
  description: string;
}

export type JoinResult = { ok: true; group: Group } | { ok: false; reason: 'not_found' | 'already_member' };

interface GroupsContextValue {
  /** Groups the current user belongs to, newest first. */
  myGroups: GroupWithMembership[];
  getGroup: (id: string) => GroupWithMembership | undefined;
  getMembers: (groupId: string) => GroupMember[];
  createGroup: (input: CreateGroupInput) => Group;
  joinByCode: (code: string) => JoinResult;
}

const GroupsContext = createContext<GroupsContextValue | null>(null);

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity

function generateJoinCode(existing: Set<string>): string {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
  } while (existing.has(code));
  return code;
}

export function normalizeJoinCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function GroupsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [groups, setGroups] = useState<Group[]>(MOCK_GROUPS);
  const [members, setMembers] = useState<GroupMember[]>(MOCK_MEMBERS);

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
        // Admins first, then by join date.
        .sort((a, b) => (a.role === b.role ? a.joinedAt.localeCompare(b.joinedAt) : a.role === 'admin' ? -1 : 1)),
    [members],
  );

  const createGroup = useCallback(
    (input: CreateGroupInput): Group => {
      const now = new Date().toISOString();
      const group: Group = {
        id: `g-${Date.now().toString(36)}`,
        name: input.name.trim(),
        sport: input.sport.trim(),
        description: input.description.trim(),
        joinCode: generateJoinCode(new Set(groups.map((g) => g.joinCode))),
        createdBy: user.id,
        createdAt: now,
      };
      setGroups((prev) => [group, ...prev]);
      setMembers((prev) => [
        ...prev,
        { groupId: group.id, userId: user.id, displayName: user.displayName, role: 'admin', joinedAt: now, avatarUrl: user.avatarUrl },
      ]);
      return group;
    },
    [groups, user],
  );

  const joinByCode = useCallback(
    (raw: string): JoinResult => {
      const code = normalizeJoinCode(raw);
      const group = groups.find((g) => g.joinCode === code);
      if (!group) return { ok: false, reason: 'not_found' };
      if (members.some((m) => m.groupId === group.id && m.userId === user.id)) {
        return { ok: false, reason: 'already_member' };
      }
      setMembers((prev) => [
        ...prev,
        { groupId: group.id, userId: user.id, displayName: user.displayName, role: 'member', joinedAt: new Date().toISOString(), avatarUrl: user.avatarUrl },
      ]);
      return { ok: true, group };
    },
    [groups, members, user],
  );

  const value = useMemo<GroupsContextValue>(
    () => ({ myGroups, getGroup, getMembers, createGroup, joinByCode }),
    [myGroups, getGroup, getMembers, createGroup, joinByCode],
  );

  return <GroupsContext.Provider value={value}>{children}</GroupsContext.Provider>;
}

export function useGroups(): GroupsContextValue {
  const ctx = useContext(GroupsContext);
  if (!ctx) throw new Error('useGroups must be used within GroupsProvider');
  return ctx;
}
