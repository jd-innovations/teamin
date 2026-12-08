import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { ApproveMembersRow, AppText, Button, Card, Screen, TextField } from '@/components';
import { useGroups } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { CODE_MAX, cleanCode, customCodeProblem, joinCodeErrorText } from '@/lib/joinRequests';
import { useTheme } from '@/theme';

/**
 * Team admins: pick the join code (docs/join-requests-design.md). The rules are checked while typing and again on the
 * server; "taken" never says which team has it. The approve switch sits right here because easy codes are guessable.
 */
export default function ChangeJoinCodeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getGroup, setJoinCode, setApproveMembers, regenerateJoinCode } = useGroups();
  const group = getGroup(id);

  const [code, setCode] = useState('');
  const [taken, setTaken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  if (!group || group.myRole !== 'admin') {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Change code' }} />
        <Card>
          <AppText color="secondary">Only the team's admins can change its code.</AppText>
        </Card>
      </Screen>
    );
  }

  const cleaned = cleanCode(code);
  const problem = cleaned.length === 0 ? null : customCodeProblem(cleaned);
  const isTaken = taken !== null && taken === cleaned;
  const canSave = cleaned.length > 0 && !problem && !isTaken && !saving && cleaned !== group.joinCode;
  const status = saved
    ? 'Saved. Share the new link or code with your team.'
    : isTaken
      ? 'That code is taken. Try another.'
      : problem ?? (cleaned.length > 0 ? 'Looks good.' : `Current code: ${group.joinCode}`);

  async function save() {
    if (!group || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      const result = await setJoinCode(group.id, cleaned);
      if (result === 'taken') {
        haptics.error();
        setTaken(cleaned);
        return;
      }
      haptics.success();
      setSaved(true);
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function useRandom() {
    if (!group) return;
    setSaving(true);
    setError(null);
    try {
      await regenerateJoinCode(group.id);
      haptics.success();
      router.back();
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggle() {
    if (!group) return;
    setToggling(true);
    try {
      await setApproveMembers(group.id, !group.approveMembers);
    } catch (e) {
      haptics.error();
      setError(joinCodeErrorText(e));
    } finally {
      setToggling(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Change code' }} />
      <AppText color="secondary" style={{ marginBottom: theme.space[5] }}>
        Pick something your team will remember. 6 to 12 letters and numbers, with at least one number.
      </AppText>

      <TextField
        label="New code"
        placeholder="HAWKS12"
        value={code}
        onChangeText={(t) => {
          setCode(t.toUpperCase());
          setSaved(false);
          setError(null);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={CODE_MAX + 4}
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        error={problem || isTaken ? status : undefined}
        hint={problem || isTaken ? undefined : status}
      />

      <Card padded={false} style={{ marginTop: theme.space[6] }}>
        <View style={{ flexDirection: 'row', gap: theme.space[3], padding: theme.space[5], borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.border.subtle }}>
          <Ionicons name="warning-outline" size={theme.space[6]} color={theme.color.icon.primary} />
          <AppText style={{ flex: 1 }}>
            Anyone with this code can join. Easy codes are easy to guess. Links, QR codes and the old code stop working.
          </AppText>
        </View>
        <ApproveMembersRow on={group.approveMembers ?? false} onToggle={() => void toggle()} disabled={toggling} />
      </Card>

      <Button label={saved ? 'Saved' : 'Save code'} onPress={() => void save()} disabled={!canSave} loading={saving} style={{ marginTop: theme.space[6] }} />
      <Button label="Use a random code instead" variant="ghost" onPress={() => void useRandom()} disabled={saving} style={{ marginTop: theme.space[3] }} />
      {error ? (
        <AppText variant="bodySmall" align="center" style={{ marginTop: theme.space[3] }}>
          {error}
        </AppText>
      ) : null}
    </Screen>
  );
}
