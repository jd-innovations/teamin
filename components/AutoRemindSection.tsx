import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useGroups } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { teamToolsErrorText } from '@/lib/teamTools';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { Toggle } from './Toggle';

export interface AutoRemindSectionProps {
  groupId: string;
  on: boolean;
}

/**
 * Team screen, admins and co-managers (docs/flow-improvements-plan.md, Batch B): the switch for automatic reminders to
 * people who haven't answered. On for teams created after it shipped, off for older teams until someone turns it on.
 */
export function AutoRemindSection({ groupId, on }: AutoRemindSectionProps) {
  const theme = useTheme();
  const { setAutoRemind } = useGroups();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    haptics.selection();
    setBusy(true);
    setError(null);
    try {
      await setAutoRemind(groupId, !on);
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: theme.space[2] }}>
      <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[1] }}>
        REMINDERS
      </AppText>
      <Card padded={false}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: on, disabled: busy }}
          accessibilityLabel="Remind people who haven't answered"
          disabled={busy}
          onPress={() => void toggle()}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], padding: theme.space[5], opacity: busy ? theme.opacity.disabled : 1 }}
        >
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <AppText variant="bodyStrong">Remind people who haven't answered</AppText>
            <AppText variant="bodySmall" color="secondary">
              {on
                ? '2 days before the event, or 1 day before the "Answer by" time if there is one.'
                : 'Off. Only the Remind button on an event sends reminders.'}
            </AppText>
          </View>
          <Toggle on={on} />
        </Pressable>
      </Card>
      <AppText variant="caption" color="secondary">
        One push (or an email if push is off), only to people who haven't answered. With the Remind button, it's at most
        once a day per event.
      </AppText>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
    </View>
  );
}
