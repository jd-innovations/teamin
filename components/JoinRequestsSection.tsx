import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useGroups } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { decideJoinRequest, joinCodeErrorText, loadJoinRequests, requestAge, type JoinRequest } from '@/lib/joinRequests';
import { onUserEvent } from '@/lib/userEvents';
import { useTheme } from '@/theme';

import { ApproveMembersRow } from './ApproveMembersRow';
import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Card } from './Card';
import { SettingsRow } from './SettingsRow';

export interface JoinRequestsSectionProps {
  groupId: string;
  joinCode: string;
  approveMembers: boolean;
}

/**
 * Team admins only (docs/join-requests-design.md): waiting join requests with Approve / Decline, then "Who can join":
 * the approve switch and the join code (opens Change code).
 */
export function JoinRequestsSection({ groupId, joinCode, approveMembers }: JoinRequestsSectionProps) {
  const theme = useTheme();
  const router = useRouter();
  const { refresh, setApproveMembers } = useGroups();
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [handled, setHandled] = useState<Record<string, 'Added' | 'Declined'>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(() => {
    loadJoinRequests(groupId).then(setRequests, () => undefined);
  }, [groupId]);

  useEffect(() => {
    load();
    // A new request adds an Activity row for admins.
    return onUserEvent('activity', load);
  }, [load]);

  async function decide(request: JoinRequest, approve: boolean) {
    setBusy(request.id);
    setError(null);
    try {
      await decideJoinRequest(request.id, approve);
      haptics.success();
      setHandled((h) => ({ ...h, [request.id]: approve ? 'Added' : 'Declined' }));
      if (approve) void refresh();
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
      load();
    } finally {
      setBusy(null);
    }
  }

  async function toggle() {
    setToggling(true);
    setError(null);
    try {
      await setApproveMembers(groupId, !approveMembers);
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
    } finally {
      setToggling(false);
    }
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      {requests.length > 0 ? (
        <>
          <SectionLabel>{`Join requests (${requests.filter((r) => !handled[r.id]).length})`}</SectionLabel>
          <Card padded={false}>
            {requests.map((r, i) => (
              <View
                key={r.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[3],
                  paddingHorizontal: theme.space[5],
                  paddingVertical: theme.space[4],
                  borderTopWidth: i === 0 ? 0 : theme.borderWidth.thin,
                  borderTopColor: theme.color.border.subtle,
                }}
              >
                <Avatar name={r.displayName} uri={r.avatarUrl} size="sm" />
                <View style={{ flex: 1, gap: theme.space[1] }}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {r.displayName}
                  </AppText>
                  <AppText variant="bodySmall" color="secondary">
                    {`Asked ${requestAge(r.createdAt)}`}
                  </AppText>
                </View>
                {handled[r.id] ? (
                  <AppText variant="bodySmall" color="secondary">
                    {handled[r.id]}
                  </AppText>
                ) : (
                  <>
                    <Button label="Decline" variant="ghost" size="sm" disabled={busy !== null} onPress={() => void decide(r, false)} />
                    <Button label="Approve" size="sm" loading={busy === r.id} disabled={busy !== null} onPress={() => void decide(r, true)} />
                  </>
                )}
              </View>
            ))}
          </Card>
          <AppText variant="caption" color="secondary">
            Only admins see requests. Requests expire after 30 days. Declining doesn't send a push.
          </AppText>
        </>
      ) : null}

      <SectionLabel style={{ marginTop: requests.length > 0 ? theme.space[4] : 0 }}>Who can join</SectionLabel>
      <Card padded={false}>
        <ApproveMembersRow on={approveMembers} onToggle={() => void toggle()} disabled={toggling} showDivider />
        <SettingsRow
          icon="key-outline"
          label="Join code"
          value={joinCode}
          showDivider={false}
          onPress={() => router.push({ pathname: '/groups/code/[id]', params: { id: groupId } })}
        />
      </Card>
      <AppText variant="caption" color="secondary">
        Off by default. Worth turning on for teams with kids, or when the code is easy to guess.
      </AppText>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
    </View>
  );
}

function SectionLabel({ children, style }: { children: string; style?: { marginTop?: number } }) {
  return (
    <AppText variant="label" color="secondary" style={style}>
      {children.toUpperCase()}
    </AppText>
  );
}
