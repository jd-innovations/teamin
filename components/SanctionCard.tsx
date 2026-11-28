import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

interface Sanction {
  kind: 'ban' | 'suspension';
  suspendedUntil: string | null;
  message: string | null;
  appealStatus: 'open' | 'upheld' | 'overturned' | null;
  appealResponse: string | null;
  canAppeal: boolean;
}

const APPEAL_MIN = 10;
const APPEAL_MAX = 1000;

/**
 * Shown on Me when the signed-in person is suspended or banned (docs/safety-center-design.md): why, until when,
 * and one appeal. Reads only their own record (my_sanction); renders nothing otherwise.
 */
export function SanctionCard() {
  const theme = useTheme();
  const [sanction, setSanction] = useState<Sanction | null>(null);
  const [appealing, setAppealing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.rpc('my_sanction');
    const row = (data as Record<string, unknown>[] | null)?.[0];
    setSanction(
      row
        ? {
            kind: row.kind as Sanction['kind'],
            suspendedUntil: (row.suspended_until as string | null) ?? null,
            message: (row.message as string | null) ?? null,
            appealStatus: (row.appeal_status as Sanction['appealStatus']) ?? null,
            appealResponse: (row.appeal_response as string | null) ?? null,
            canAppeal: row.can_appeal === true,
          }
        : null,
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('submit_appeal', { p_message: text.trim() });
    setBusy(false);
    if (rpcError) {
      haptics.error();
      setError(/already_appealed/.test(rpcError.message) ? 'You already appealed this decision.' : "Couldn't send your appeal. Try again.");
      return;
    }
    haptics.success();
    setAppealing(false);
    setText('');
    await load();
  }

  if (!sanction) return null;
  const until = sanction.suspendedUntil ? new Date(sanction.suspendedUntil).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;

  return (
    <Card style={{ gap: theme.space[3], marginBottom: theme.space[6] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <Ionicons name="alert-circle-outline" size={theme.space[6]} color={theme.color.icon.primary} />
        <AppText variant="heading" style={{ flex: 1 }}>
          {sanction.kind === 'ban' ? 'Your account is banned' : 'Your account is suspended'}
        </AppText>
      </View>
      <AppText color="secondary">
        {sanction.kind === 'ban' ? "You can still read, but you can't post, message or list items." : `You can't post, message or list items until ${until}.`}
      </AppText>
      {sanction.message ? <AppText>{sanction.message}</AppText> : null}

      {sanction.appealStatus === 'open' ? (
        <AppText variant="bodySmall" color="secondary">
          Your appeal is with a moderator. We'll let you know the decision.
        </AppText>
      ) : sanction.appealStatus === 'upheld' ? (
        <AppText variant="bodySmall" color="secondary">
          {`Your appeal was reviewed and the decision stays.${sanction.appealResponse ? ` “${sanction.appealResponse}”` : ''}`}
        </AppText>
      ) : sanction.canAppeal ? (
        <Button label="Appeal this decision" variant="secondary" size="sm" onPress={() => setAppealing(true)} />
      ) : null}

      <Sheet visible={appealing} onClose={() => setAppealing(false)}>
        <AppText variant="heading">Appeal</AppText>
        <AppText color="secondary">Tell a moderator why this decision should change. You can appeal once, so include anything that helps.</AppText>
        <TextField label="Your appeal" value={text} onChangeText={setText} maxLength={APPEAL_MAX} multiline hint={`${text.trim().length}/${APPEAL_MAX}`} />
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label="Send appeal" onPress={() => void submit()} loading={busy} disabled={text.trim().length < APPEAL_MIN} />
        <Button label="Cancel" variant="ghost" onPress={() => setAppealing(false)} disabled={busy} />
      </Sheet>
    </Card>
  );
}
