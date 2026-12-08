import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { cancelJoinRequest, loadMyJoinRequests, type MyJoinRequest } from '@/lib/joinRequests';
import { useGroups } from '@/lib/groups';
import { onUserEvent } from '@/lib/userEvents';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

/**
 * Groups tab: teams you asked to join that haven't let you in yet (docs/join-requests-design.md). Re-read when the tab
 * comes into focus and when an Activity row arrives; once approved the team shows up in the list itself.
 */
export function PendingJoinRequests() {
  const theme = useTheme();
  const [requests, setRequests] = useState<MyJoinRequest[]>([]);

  const load = useCallback(() => {
    loadMyJoinRequests().then(setRequests, () => undefined);
  }, []);

  const { refresh } = useGroups();
  useFocusEffect(load);
  // An approval or decline adds an Activity row: re-read, and pick up the team if it let you in.
  useEffect(
    () =>
      onUserEvent('activity', () => {
        load();
        void refresh();
      }),
    [load, refresh],
  );

  if (requests.length === 0) return null;

  return (
    <View style={{ marginTop: theme.space[5], gap: theme.space[3] }}>
      {requests.map((r) => (
        <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <AppText variant="bodyStrong">{r.groupName}</AppText>
            <AppText variant="bodySmall" color="secondary">
              Waiting for approval
            </AppText>
          </View>
          <Button
            label="Cancel"
            variant="ghost"
            size="sm"
            onPress={() => {
              void cancelJoinRequest(r.id).then(() => {
                haptics.success();
                load();
              }, () => haptics.error());
            }}
          />
        </Card>
      ))}
    </View>
  );
}
