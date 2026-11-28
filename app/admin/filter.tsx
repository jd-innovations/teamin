import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, ChipGrid, DataTable, Screen, TextField, type DataColumn } from '@/components';
import { listFilterTerms, setFilterTermActive, testFilterText, upsertFilterTerm, type FilterTerm } from '@/lib/adminSafety';
import { haptics } from '@/lib/haptics';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

const SEVERITY: { value: FilterTerm['severity']; label: string }[] = [
  { value: 'profanity', label: 'Vulgar: blocked in shared posts' },
  { value: 'hate', label: 'Hate: blocked everywhere, chat too' },
];

const SEVERITY_LABEL: Record<FilterTerm['severity'], string> = { profanity: 'Vulgar', hate: 'Hate' };

/**
 * Word filter (docs/moderation-design.md, docs/safety-center-design.md). Words are whole words; letters may repeat
 * and common swaps (0 for o, $ for s) are caught. Turning a word off keeps it in the list.
 */
export default function AdminWordFilter() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listFilterTerms);
  const [term, setTerm] = useState('');
  const [severity, setSeverity] = useState<FilterTerm['severity']>('profanity');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  const [result, setResult] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setFormError(null);
    try {
      await upsertFilterTerm(term, severity);
      haptics.success();
      setTerm('');
      await refresh();
    } catch {
      haptics.error();
      setFormError('Use letters and single spaces only, up to 40 characters.');
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setResult(null);
    try {
      const sev = await testFilterText(sample);
      setResult(sev === 'hate' ? 'Blocked everywhere (hate).' : sev === 'profanity' ? 'Blocked in shared posts; allowed in chat (vulgar).' : 'Allowed.');
    } catch {
      setResult("Couldn't check. Try again.");
    }
  }

  async function toggle(t: FilterTerm) {
    try {
      await setFilterTermActive(t.term, !t.active);
      await refresh();
    } catch {
      setFormError("Couldn't change that word. Try again.");
    }
  }

  const columns: DataColumn<FilterTerm>[] = [
    { key: 'term', label: 'Word', value: (t) => t.term, flex: 2 },
    { key: 'severity', label: 'Type', value: (t) => SEVERITY_LABEL[t.severity] },
    { key: 'active', label: 'Status', value: (t) => (t.active ? 'On' : 'Off') },
  ];

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[2] }}>
        Word filter
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Posts with these words are refused before they're saved. Vulgar words are blocked in listings, names, groups, events, announcements
        and bios; hate words are blocked everywhere, including chat. People are never told which word matched. Tap a word to turn it on or
        off.
      </AppText>

      <Card style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
        <AppText variant="heading">Test a sentence</AppText>
        <TextField label="Text" value={sample} onChangeText={setSample} />
        <Button label="Check" variant="secondary" size="sm" onPress={() => void test()} disabled={!sample.trim()} />
        {result ? <AppText variant="bodyStrong">{result}</AppText> : null}
      </Card>

      <Card style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
        <AppText variant="heading">Add a word</AppText>
        <TextField label="Word or short phrase" value={term} onChangeText={setTerm} autoCapitalize="none" autoCorrect={false} />
        <ChipGrid options={SEVERITY} value={severity} onChange={(v) => setSeverity(v as FilterTerm['severity'])} />
        <Button label="Add" size="sm" loading={busy} onPress={() => void add()} disabled={!term.trim()} />
        {formError ? <AppText variant="bodySmall">{formError}</AppText> : null}
      </Card>

      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <View style={{ gap: theme.space[3] }}>
          <AppText>{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </View>
      ) : (
        <DataTable rows={data ?? []} columns={columns} rowKey={(t) => t.term} onRowPress={(t) => void toggle(t)} searchPlaceholder="Find a word" />
      )}
    </Screen>
  );
}
