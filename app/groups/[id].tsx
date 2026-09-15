import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, MemberRow, Screen } from '@/components';
import { useGroups } from '@/lib/groups';
import { useMessages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function GroupDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getGroup, getMembers } = useGroups();
  const { user } = useSession();
  const { openDirect } = useMessages();
  const router = useRouter();

  const group = getGroup(id);
  const members = group ? getMembers(group.id) : [];

  if (!group) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Group' }} />
        <Card>
          <AppText variant="heading">Group not found</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            It may have been removed, or the link is wrong.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const isAdmin = group.myRole === 'admin';

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: group.name }} />

      <AppText variant="title">{group.name}</AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        {group.sport}
      </AppText>

      {group.description ? (
        <Card style={{ marginBottom: theme.space[5] }}>
          <AppText>{group.description}</AppText>
        </Card>
      ) : null}

      {isAdmin ? <JoinCodeCard code={group.joinCode} /> : null}

      <SectionTitle>{`Roster · ${group.memberCount}`}</SectionTitle>
      <Card padded={false}>
        {members.map((member, index) => (
          <MemberRow
            key={member.userId}
            member={member}
            isCurrentUser={member.userId === user.id}
            showDivider={index < members.length - 1}
            onPress={
              member.userId === user.id || group.myRole === null
                ? undefined
                : () => {
                    void openDirect(member.userId).then((conversationId) =>
                      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } }),
                    );
                  }
            }
          />
        ))}
      </Card>

      {group.myRole === null ? (
        <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[5] }}>
          You are not a member of this group.
        </AppText>
      ) : null}
    </Screen>
  );
}

/** Admin-only: shows the shareable join code with a copy action. */
function JoinCodeCard({ code }: { code: string }) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <Card style={{ marginBottom: theme.space[7] }}>
      <AppText variant="label" color="secondary">
        JOIN CODE
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space[4], marginTop: theme.space[2] }}>
        <AppText variant="display" accessibilityLabel={`Join code ${code.split('').join(' ')}`}>
          {code}
        </AppText>
        <Button
          label={copied ? 'Copied' : 'Copy'}
          variant="secondary"
          size="sm"
          onPress={async () => {
            await Clipboard.setStringAsync(code);
            setCopied(true);
          }}
        />
      </View>
      <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[3] }}>
        Share this code so players and parents can join.
      </AppText>
    </Card>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
