import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { haptics } from '@/lib/haptics';
import { hasCalendarFeed, removeCalendarFeed, resetCalendarFeed, teamToolsErrorText, webcalUrl } from '@/lib/teamTools';
import { useTheme } from '@/theme';

/**
 * Calendar sync: a private subscription link with every group's schedule. The link is shown once
 * when created (the server keeps only a hash), so "Get a new link" is how you see it again; that
 * also turns the old link off. See docs/team-tools-design.md, feature 5.
 */
export default function CalendarSyncScreen() {
  const theme = useTheme();
  const [active, setActive] = useState<boolean | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    hasCalendarFeed()
      .then(setActive)
      .catch(() => setActive(false));
  }, []);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const next = await resetCalendarFeed();
      setUrl(next);
      setActive(true);
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setError(null);
    try {
      await removeCalendarFeed();
      setUrl(null);
      setActive(false);
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Calendar sync' }} />

      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Add every group's practices, games and socials to Apple Calendar, Google Calendar or Outlook. New and changed events show up on
        their own, usually within an hour.
      </AppText>

      {active === null ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : url ? (
        <Card style={{ gap: theme.space[4] }}>
          <AppText variant="heading">Your calendar link</AppText>
          {Platform.OS !== 'web' ? (
            <Button label="Add to Calendar" onPress={() => void Linking.openURL(webcalUrl(url))} />
          ) : null}
          <Button
            label={copied ? 'Copied' : 'Copy link'}
            variant={Platform.OS === 'web' ? 'primary' : 'secondary'}
            onPress={async () => {
              await Clipboard.setStringAsync(url);
              haptics.success();
              setCopied(true);
            }}
          />
          <AppText variant="bodySmall" color="secondary">
            {Platform.OS === 'web'
              ? 'In Google Calendar: Other calendars, +, From URL, then paste. In Outlook: Add calendar, Subscribe from web.'
              : 'Add to Calendar opens Apple Calendar. For Google Calendar, copy the link and add it under Other calendars, From URL.'}
          </AppText>
          <AppText variant="bodySmall" color="secondary">
            Anyone with this link can see your schedule, so keep it to yourself. It's shown only now; get a new link any time.
          </AppText>
        </Card>
      ) : active ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText variant="heading">Calendar sync is on</AppText>
          <AppText color="secondary">
            Your link is working. For your privacy it isn't shown again. Get a new link to add another calendar; the old link stops
            working.
          </AppText>
          <Button label="Get a new link" onPress={() => void create()} loading={busy} />
        </Card>
      ) : (
        <Button label="Create calendar link" onPress={() => void create()} loading={busy} />
      )}

      {active ? (
        <View style={{ marginTop: theme.space[5] }}>
          {url ? <Button label="Get a new link" variant="secondary" onPress={() => void create()} disabled={busy} style={{ marginBottom: theme.space[3] }} /> : null}
          <Button label="Turn off calendar sync" variant="ghost" onPress={() => void turnOff()} disabled={busy} />
        </View>
      ) : null}

      {error ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[4] }}>
          {error}
        </AppText>
      ) : null}
    </Screen>
  );
}
