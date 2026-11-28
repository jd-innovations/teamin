import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, Screen, TextField } from '@/components';
import { listAppeals, resolveAppeal, type AdminAppeal } from '@/lib/adminSafety';
import { haptics } from '@/lib/haptics';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Appeals (docs/safety-center-design.md): one per ban or suspension. Overturning lifts it right away; either way
 * the person is told, with your response.
 */
export default function AdminAppeals() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listAppeals);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const visible = (data ?? []).filter((a) => filter === 'all' || a.status === 'open');

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Appeals
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[4] }}>
        People who were suspended or banned can appeal once. Accepting lifts the suspension or ban right away. Your response is shown to
        them, so don't quote reports or name who reported them.
      </AppText>
      <View style={{ marginBottom: theme.space[4] }}>
        <ChipGrid
          options={[
            { value: 'open', label: 'Open' },
            { value: 'all', label: 'All' },
          ]}
          value={filter}
          onChange={(v) => setFilter(v as 'open' | 'all')}
        />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card style={{ gap: theme.space[3] }}>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <AppText color="secondary">{filter === 'open' ? 'No open appeals.' : 'No appeals yet.'}</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visible.map((a) => (
            <AppealCard key={a.id} appeal={a} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function AppealCard({ appeal, onChanged }: { appeal: AdminAppeal; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [response, setResponse] = useState('');
  const [busy, setBusy] = useState<'upheld' | 'overturned' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: 'upheld' | 'overturned') {
    setBusy(decision);
    setError(null);
    try {
      await resolveAppeal(appeal.id, decision, response.trim());
      haptics.success();
      await onChanged();
    } catch {
      haptics.error();
      setError("That didn't work. Refresh and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card style={{ gap: theme.space[3] }}>
      <AppText variant="label" color="secondary">
        {`${(appeal.userName ?? 'Unknown').toUpperCase()} · ${appeal.sanctionKind.toUpperCase()} SINCE ${when(appeal.sanctionStartedAt).toUpperCase()}`}
      </AppText>
      <AppText selectable>{appeal.message}</AppText>
      <AppText variant="caption" color="tertiary">{`Appealed ${when(appeal.createdAt)}`}</AppText>
      {appeal.status === 'open' ? (
        <>
          <TextField label="Response to them (optional)" value={response} onChangeText={setResponse} maxLength={1000} multiline />
          <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
            <Button label={`Accept: lift the ${appeal.sanctionKind}`} size="sm" loading={busy === 'overturned'} onPress={() => void decide('overturned')} />
            <Button label="Keep the decision" variant="secondary" size="sm" loading={busy === 'upheld'} onPress={() => void decide('upheld')} />
          </View>
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        </>
      ) : (
        <AppText variant="bodySmall" color="secondary">
          {`${appeal.status === 'overturned' ? 'Accepted' : 'Kept'}${appeal.resolvedAt ? ` ${when(appeal.resolvedAt)}` : ''}${appeal.response ? ` · “${appeal.response}”` : ''}`}
        </AppText>
      )}
    </Card>
  );
}
