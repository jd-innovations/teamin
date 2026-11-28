import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, DateTimeField, Screen, TextField } from '@/components';
import { BANNER_MAX, createBanner, isInAppLink, listBanners, setBannerActive, type Banner } from '@/lib/adminMessages';
import { haptics } from '@/lib/haptics';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * In-app banners (docs/messages-design.md): a line at the top of Home for every signed-in member until it ends or you
 * turn it off. Members can dismiss it on their device.
 */
export default function AdminBanners() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listBanners);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const linkOk = !link || isInAppLink(link.trim());

  async function add() {
    setBusy(true);
    setFormError(null);
    try {
      await createBanner(message, link || null, endDate ? new Date(`${endDate}T23:59`) : null);
      haptics.success();
      setMessage('');
      setLink('');
      setEndDate('');
      await refresh();
    } catch {
      haptics.error();
      setFormError('Check the message, the link and the end date (it must be in the future).');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Banners
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        A short line at the top of everyone's Home screen: new features, scheduled maintenance, policy changes. The newest active banner
        shows.
      </AppText>

      <Card style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
        <AppText variant="heading">New banner</AppText>
        <TextField label="Message" value={message} onChangeText={setMessage} maxLength={BANNER_MAX} hint={`${message.length}/${BANNER_MAX}`} />
        <TextField
          label="Opens (optional)"
          placeholder="/settings/help"
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          autoCorrect={false}
          error={linkOk ? undefined : 'Use a TeamIn page path starting with /.'}
        />
        <DateTimeField label="Last day (optional)" mode="date" value={endDate} onChange={setEndDate} />
        <Button label="Show banner" size="sm" loading={busy} disabled={!message.trim() || !linkOk} onPress={() => void add()} />
        {formError ? <AppText variant="bodySmall">{formError}</AppText> : null}
      </Card>

      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <AppText>{error}</AppText>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {(data ?? []).map((b) => (
            <BannerRow key={b.id} banner={b} onChanged={refresh} />
          ))}
          {(data ?? []).length === 0 ? (
            <Card>
              <AppText color="secondary">No banners yet.</AppText>
            </Card>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

function BannerRow({ banner, onChanged }: { banner: Banner; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const ended = banner.endsAt !== null && new Date(banner.endsAt).getTime() < Date.now();
  return (
    <Card style={{ gap: theme.space[2] }}>
      <AppText variant="label" color="secondary">
        {`${banner.active && !ended ? 'SHOWING' : ended ? 'ENDED' : 'OFF'} · FROM ${when(banner.startsAt).toUpperCase()}${banner.endsAt ? ` TO ${when(banner.endsAt).toUpperCase()}` : ''}`}
      </AppText>
      <AppText>{banner.message}</AppText>
      {banner.link ? (
        <AppText variant="caption" color="tertiary">
          {`Opens ${banner.link}`}
        </AppText>
      ) : null}
      {!ended ? (
        <Button
          label={banner.active ? 'Turn off' : 'Turn on'}
          variant="secondary"
          size="sm"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await setBannerActive(banner.id, !banner.active);
              await onChanged();
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </Card>
  );
}
