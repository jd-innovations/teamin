import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { AppText, Button, Card, ChipGrid, LocationPicker, OptionList, Screen, SettingsGroup, TextField, Toggle, resolveLocation, type PickedLocation } from '@/components';
import { ROLE_LABEL, ROLES, SKILL_LABEL, SKILLS, SPORTS, useMyDirectoryProfile, type MyDirectoryProfile, type Skill, type Sport } from '@/lib/directory';
import { moderationErrorText } from '@/lib/moderation';
import { useTheme } from '@/theme';

const MAX_SPORTS = 8;

/**
 * Your directory entry. Off by default; listing needs the 18+ confirmation.
 * The area is looked up from what you type and stored rounded to ~1 km.
 */
export default function DirectoryProfileEditScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, moderation, error: loadError, save } = useMyDirectoryProfile();
  const [draft, setDraft] = useState<MyDirectoryProfile | null>(null);
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [mapRemoved, setMapRemoved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile && !draft) {
      setDraft(profile);
      if (profile.latitude !== null && profile.longitude !== null) {
        setPicked({ coords: { latitude: profile.latitude, longitude: profile.longitude }, query: profile.areaName.trim() });
      }
    }
  }, [profile, draft]);

  if (!draft) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Directory profile' }} />
        {loadError ? <AppText color="secondary">{loadError}</AppText> : <ActivityIndicator color={theme.color.icon.secondary} />}
      </Screen>
    );
  }

  const set = (patch: Partial<MyDirectoryProfile>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const selected = draft.sports.map((s) => s.sport);

  function toggleSport(sport: Sport) {
    if (selected.includes(sport)) set({ sports: draft!.sports.filter((s) => s.sport !== sport) });
    else if (draft!.sports.length < MAX_SPORTS) set({ sports: [...draft!.sports, { sport, skill: 'intermediate' }] });
  }

  async function onSave() {
    if (!draft) return;
    setError(null);
    if (draft.listed && !draft.adultConfirmed) {
      setError('Confirm you are 18 or older to be listed.');
      return;
    }
    setSaving(true);
    try {
      const coords = await resolveLocation(draft.areaName, picked, mapRemoved);
      await save({ ...draft, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null });
      router.back();
    } catch (e) {
      setError(moderationErrorText(e) ?? 'Could not save. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Directory profile' }} />

      {moderation ? (
        <Card variant="sunken" style={{ marginBottom: theme.space[6], gap: theme.space[1] }}>
          <AppText variant="bodyStrong">Hidden by a moderator</AppText>
          <AppText variant="bodySmall" color="secondary">
            {moderation.reason ? `${moderation.reason}. ` : ''}Other people can't find you in the directory right now, even if listing is on. Your
            account, chats and groups are not affected.
          </AppText>
        </Card>
      ) : null}

      <SettingsGroup label="Visibility">
        <ToggleRow
          label="List me in the directory"
          hint="Off by default. Turn it off any time and you disappear from search and the map."
          on={draft.listed}
          onToggle={() => set({ listed: !draft.listed })}
        />
        <ToggleRow
          label="I'm 18 or older"
          hint="The directory is for adults only."
          on={draft.adultConfirmed}
          onToggle={() => set({ adultConfirmed: !draft.adultConfirmed, listed: draft.adultConfirmed ? false : draft.listed })}
          last
        />
      </SettingsGroup>

      <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
        ROLE
      </AppText>
      <OptionList options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={draft.role} onChange={(role) => set({ role })} />

      <AppText variant="label" color="secondary" style={{ marginTop: theme.space[7], marginBottom: theme.space[3] }}>
        {`SPORTS (UP TO ${MAX_SPORTS})`}
      </AppText>
      <ChipGrid options={SPORTS.map((s) => ({ value: s, label: s }))} value={selected} onChange={(v) => toggleSport(v as Sport)} />
      {draft.sports.length > 0 ? (
        <Card style={{ marginTop: theme.space[4], gap: theme.space[4] }}>
          {draft.sports.map((s) => (
            <View key={s.sport} style={{ gap: theme.space[2] }}>
              <AppText variant="bodyStrong">{s.sport}</AppText>
              <ChipGrid
                options={SKILLS.map((k) => ({ value: k, label: SKILL_LABEL[k] }))}
                value={s.skill}
                onChange={(skill) => set({ sports: draft.sports.map((x) => (x.sport === s.sport ? { ...x, skill: skill as Skill } : x)) })}
              />
            </View>
          ))}
        </Card>
      ) : null}

      <TextField
        label="About you"
        hint={`${draft.bio.length}/300. Don't include your address or phone number.`}
        value={draft.bio}
        onChangeText={(bio) => set({ bio: bio.slice(0, 300) })}
        multiline
        placeholder="Weekend soccer player looking for a Sunday league."
        style={{ marginTop: theme.space[7], marginBottom: theme.space[5] }}
      />

      <TextField
        label="Area"
        hint="Neighborhood, city or ZIP code. Others see an area about 1 km wide, never an address."
        value={draft.areaName}
        onChangeText={(areaName) => set({ areaName: areaName.slice(0, 100) })}
        placeholder="South Austin"
        style={{ marginBottom: theme.space[4] }}
      />
      <LocationPicker
        query={draft.areaName}
        name={draft.areaName.trim()}
        value={picked}
        approximate
        onChange={(v) => {
          setPicked(v);
          setMapRemoved(v === null);
        }}
      />

      <Card variant="sunken" style={{ marginTop: theme.space[7], gap: theme.space[1] }}>
        <AppText variant="bodyStrong">What others see</AppText>
        <AppText variant="bodySmall" color="secondary">
          Your name and photo, role, sports and skill, what you wrote above, and your approximate area. Never your email, and never an
          exact location. People you block never see you, and you never see them.
        </AppText>
      </Card>

      {error ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[4] }}>
          {error}
        </AppText>
      ) : null}
      <Button label="Save" onPress={() => void onSave()} loading={saving} style={{ marginTop: theme.space[5] }} />
    </Screen>
  );
}

function ToggleRow({ label, hint, on, onToggle, last = false }: { label: string; hint: string; on: boolean; onToggle: () => void; last?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={() => {
        haptics.selection();
        onToggle();
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        padding: theme.space[5],
        borderBottomWidth: last ? 0 : theme.borderWidth.thin,
        borderBottomColor: theme.color.border.subtle,
      }}
    >
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText>{label}</AppText>
        <AppText variant="caption" color="secondary">
          {hint}
        </AppText>
      </View>
      <Toggle on={on} />
    </Pressable>
  );
}
