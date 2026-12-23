import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { AppText, Button, Card, Screen, TextField } from '@/components';
import { GROUP_LIMITS, useGroups, type GroupWithMembership } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { useMessages } from '@/lib/messages';
import { moderationErrorText } from '@/lib/moderation';
import { useTheme } from '@/theme';

/** Group admins: change the name, sport and description. RLS and the column limits enforce the same rules on the server. */
export default function EditGroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getGroup, isLoading } = useGroups();
  const group = getGroup(id);

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Edit group' }} />
      {group?.myRole === 'admin' ? (
        // Mounted only once the group is loaded, so the fields start from its saved text.
        <EditGroupForm key={group.id} group={group} />
      ) : (
        <Card>
          <AppText color="secondary">{isLoading ? 'Loading…' : "Only the group's admins can edit it."}</AppText>
        </Card>
      )}
    </Screen>
  );
}

function EditGroupForm({ group }: { group: GroupWithMembership }) {
  const theme = useTheme();
  const router = useRouter();
  const { updateDetails } = useGroups();
  const { refreshConversations } = useMessages();

  const [name, setName] = useState(group.name);
  const [sport, setSport] = useState(group.sport);
  const [description, setDescription] = useState(group.description);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameMissing = name.trim().length < GROUP_LIMITS.nameMin;
  const sportMissing = sport.trim().length === 0;

  async function save() {
    setSubmitted(true);
    setError(null);
    if (nameMissing || sportMissing) {
      haptics.error();
      return;
    }
    setSaving(true);
    try {
      const updated = await updateDetails(group.id, { name, sport, description });
      haptics.success();
      // The team chat is titled with the group's name.
      if (updated.name !== group.name) void refreshConversations();
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/groups/[id]', params: { id: group.id } });
    } catch (e) {
      haptics.error();
      setError(moderationErrorText(e) ?? 'Could not save the changes. Check your connection and try again.');
      setSaving(false);
    }
  }

  return (
    <>
      <TextField
        label="Group name"
        value={name}
        onChangeText={setName}
        maxLength={GROUP_LIMITS.name}
        error={submitted && nameMissing ? 'Give the group a name.' : undefined}
        autoCapitalize="words"
        returnKeyType="next"
        style={{ marginBottom: theme.space[5] }}
      />
      <TextField
        label="Sport or activity"
        value={sport}
        onChangeText={setSport}
        maxLength={GROUP_LIMITS.sport}
        error={submitted && sportMissing ? 'What sport or activity is this for?' : undefined}
        autoCapitalize="words"
        returnKeyType="next"
        style={{ marginBottom: theme.space[5] }}
      />
      <TextField
        label="Description"
        hint="Optional. Practice times, location, anything new members should know."
        placeholder="Practices Tue/Thu at Riverside Park"
        value={description}
        onChangeText={setDescription}
        maxLength={GROUP_LIMITS.description}
        multiline
        style={{ marginBottom: theme.space[6] }}
      />
      {error ? (
        <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
          {error}
        </AppText>
      ) : null}
      <Button label="Save" onPress={() => void save()} loading={saving} />
    </>
  );
}
