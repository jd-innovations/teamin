import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { REMINDER_LEAD_MINUTES, reminders } from '@/lib/reminders';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface ReminderToggleProps {
  eventId: string;
  title: string;
  startsAt: string;
}

/**
 * "Remind me" switch for an event. Native schedules a local notification an
 * hour before; web only remembers the choice until push exists (Phase 7).
 */
export function ReminderToggle({ eventId, title, startsAt }: ReminderToggleProps) {
  const theme = useTheme();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const tooLate = new Date(startsAt).getTime() - REMINDER_LEAD_MINUTES * 60_000 <= Date.now();

  useEffect(() => {
    let cancelled = false;
    reminders.isSet(eventId).then((v) => {
      if (cancelled) return;
      setEnabled(v);
      setBusy(false);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function toggle(next: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      if (next) {
        const ok = await reminders.set(eventId, title, startsAt);
        setEnabled(ok);
        if (!ok) setNotice('Reminders need notification permission.');
      } else {
        await reminders.clear(eventId);
        setEnabled(false);
      }
    } finally {
      setBusy(false);
    }
  }

  if (tooLate) return null;

  return (
    <Card>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled, disabled: busy }}
        accessibilityLabel={`Remind me ${REMINDER_LEAD_MINUTES} minutes before`}
        onPress={() => void toggle(!enabled)}
        disabled={busy}
        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}
      >
        <Ionicons name={enabled ? 'notifications' : 'notifications-outline'} size={theme.space[7]} color={theme.color.icon.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">Remind me</AppText>
          <AppText variant="bodySmall" color="secondary">
            {reminders.supported
              ? `${REMINDER_LEAD_MINUTES} minutes before it starts.`
              : 'Saved for when notifications reach the web app.'}
          </AppText>
          {notice ? (
            <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[1] }}>
              {notice}
            </AppText>
          ) : null}
        </View>
        <Toggle on={enabled} />
      </Pressable>
    </Card>
  );
}

/** Token-styled switch visual. Native Switch ignores theme colors on web. */
function Toggle({ on }: { on: boolean }) {
  const theme = useTheme();
  const height = theme.space[8];
  const width = theme.space[10] + theme.space[2];
  const inset = theme.space[1];
  const thumb = height - inset * 2;
  return (
    <View
      style={{
        width,
        height,
        borderRadius: theme.radius.full,
        backgroundColor: on ? theme.color.surface.inverse : theme.color.border.strong,
        justifyContent: 'center',
        padding: inset,
        alignItems: on ? 'flex-end' : 'flex-start',
      }}
    >
      <View style={{ width: thumb, height: thumb, borderRadius: theme.radius.full, backgroundColor: theme.color.background.primary }} />
    </View>
  );
}
