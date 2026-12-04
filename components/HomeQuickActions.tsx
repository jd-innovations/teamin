import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import type { GroupWithMembership } from '@/lib/groups';
import { useMessages } from '@/lib/messages';
import { canManage } from '@/lib/teamTools';

import { ActionMenu } from './ActionMenu';
import { GroupActionGrid, type GroupAction } from './GroupActionGrid';

interface Pick {
  title: string;
  groups: GroupWithMembership[];
  go: (group: GroupWithMembership) => void;
}

/**
 * Home shortcuts that depend on who you are. Organizers (admin or co-manager of any group): New event, Announce,
 * Team chat, Invite. Members: Team chat, Invite. Nothing until you're on a team (the "Get on a team" card covers that).
 * An action that needs a group goes straight there with one group, and asks which team with several. Same tiles as
 * the group screen's action row.
 */
export function HomeQuickActions({ groups }: { groups: GroupWithMembership[] }) {
  const router = useRouter();
  const { conversations } = useMessages();
  const [pick, setPick] = useState<Pick | null>(null);

  if (groups.length === 0) return null;
  const managed = groups.filter((g) => canManage(g.myRole));
  const chatFor = (g: GroupWithMembership) => conversations.find((c) => c.groupId === g.id);
  const withChat = groups.filter((g) => chatFor(g));

  function choose(title: string, list: GroupWithMembership[], go: (g: GroupWithMembership) => void) {
    if (list.length === 1) go(list[0]);
    else setPick({ title, groups: list, go });
  }

  const actions: GroupAction[] = [];
  if (managed.length > 0) {
    actions.push({
      key: 'event',
      icon: 'calendar-outline',
      label: 'New event',
      // The editor has its own team picker, so several managed groups need no extra step.
      onPress: () => router.push(managed.length === 1 ? { pathname: '/events/create', params: { groupId: managed[0].id } } : '/events/create'),
    });
    actions.push({
      key: 'announce',
      icon: 'megaphone-outline',
      label: 'Announce',
      onPress: () => choose('Announce to which team?', managed, (g) => router.push({ pathname: '/groups/[id]', params: { id: g.id, open: 'announce' } })),
    });
  }
  actions.push({
    key: 'chat',
    icon: 'chatbubbles-outline',
    label: 'Team chat',
    disabled: withChat.length === 0,
    onPress: () =>
      choose('Open which team chat?', withChat, (g) => {
        const chat = chatFor(g);
        if (chat) router.push({ pathname: '/conversations/[id]', params: { id: chat.id } });
      }),
  });
  actions.push({
    key: 'invite',
    icon: 'person-add-outline',
    label: 'Invite',
    onPress: () => choose('Invite to which team?', groups, (g) => router.push({ pathname: '/groups/[id]', params: { id: g.id, open: 'invite' } })),
  });

  return (
    <>
      <GroupActionGrid actions={actions} />
      <ActionMenu
        visible={pick !== null}
        title={pick?.title}
        options={(pick?.groups ?? []).map((g) => ({ label: g.name, onPress: () => pick?.go(g) }))}
        onClose={() => setPick(null)}
      />
    </>
  );
}
