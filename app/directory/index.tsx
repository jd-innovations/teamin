import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, TextInput, View } from 'react-native';

import { AppText, Avatar, Button, Card, ChipGrid, DirectoryMap, OptionList, Screen, Sheet } from '@/components';
import {
  DISTANCES_MI,
  ROLE_LABEL,
  ROLES,
  SKILL_LABEL,
  SKILLS,
  SPORTS,
  formatMiles,
  searchDirectory,
  useMyDirectoryProfile,
  type DirectoryFilter,
  type DirectoryPerson,
  type Origin,
  type Skill,
  type Sport,
} from '@/lib/directory';
import { getCurrentCoords } from '@/lib/location';
import { useFontScale, useTheme } from '@/theme';

const EMPTY: DirectoryFilter = { query: '', sport: null, skill: null, role: null, maxMiles: null };

/**
 * Find people: search by name, filter by sport / skill / role / distance, as a
 * list or (iPhone) a map of approximate areas. Only adults who opted in are
 * listed; the server applies listing, ban and block rules.
 */
export default function DirectoryScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const router = useRouter();
  const { profile: mine } = useMyDirectoryProfile();

  const [filter, setFilter] = useState<DirectoryFilter>(EMPTY);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'sport' | 'role' | 'distance' | null>(null);
  const [deviceOrigin, setDeviceOrigin] = useState<Origin | null>(null);
  const [locating, setLocating] = useState(false);

  // Distances are measured from your own (rounded) directory area, or else your rounded device location.
  const origin: Origin | null = useMemo(
    () => (mine?.latitude != null && mine.longitude != null ? { latitude: mine.latitude, longitude: mine.longitude } : deviceOrigin),
    [mine?.latitude, mine?.longitude, deviceOrigin],
  );

  async function ensureOrigin(): Promise<boolean> {
    if (origin) return true;
    setLocating(true);
    const coords = await getCurrentCoords();
    setLocating(false);
    if (coords) setDeviceOrigin(coords);
    return coords !== null;
  }

  // Search, debounced for typing.
  const requestId = useRef(0);
  useEffect(() => {
    const id = ++requestId.current;
    const t = setTimeout(
      () => {
        setLoading(true);
        setError(null);
        searchDirectory(filter, origin, view === 'map' ? 200 : 50)
          .then((list) => id === requestId.current && setPeople(list))
          .catch(() => id === requestId.current && setError('Could not load the directory. Check your connection.'))
          .finally(() => id === requestId.current && setLoading(false));
      },
      filter.query ? 300 : 0,
    );
    return () => clearTimeout(t);
  }, [filter, origin, view]);

  const open = (p: DirectoryPerson) => router.push({ pathname: '/directory/[id]', params: { id: p.userId } });
  const body = theme.typography.body;
  const sportLabel = filter.sport ? `${filter.sport}${filter.skill ? ` · ${SKILL_LABEL[filter.skill]}` : ''}` : filter.skill ? SKILL_LABEL[filter.skill] : 'Sport';

  const header = (
    <View style={{ gap: theme.space[3], paddingBottom: theme.space[3] }}>
      {mine && !mine.listed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/directory/profile')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[3],
            padding: theme.space[4],
            borderRadius: theme.radius.lg,
            backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.border.subtle,
          })}
        >
          <Ionicons name="person-add-outline" size={theme.space[6]} color={theme.color.icon.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">You're not listed</AppText>
            <AppText variant="bodySmall" color="secondary">
              Add your sports and area so others can find you. Adults only, off by default.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Pressable>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingHorizontal: theme.space[4],
          backgroundColor: theme.color.surface.card,
          borderRadius: theme.radius.full,
          borderWidth: theme.borderWidth.thin,
          borderColor: theme.color.border.default,
          minHeight: theme.layout.minTouchTarget,
        }}
      >
        <Ionicons name="search" size={theme.space[6]} color={theme.color.icon.secondary} />
        <TextInput
          value={filter.query}
          onChangeText={(query) => setFilter((f) => ({ ...f, query }))}
          placeholder="Search by name"
          placeholderTextColor={theme.color.text.tertiary}
          accessibilityLabel="Search people by name"
          autoCorrect={false}
          returnKeyType="search"
          style={{
            flex: 1,
            color: theme.color.text.primary,
            fontSize: body.fontSize * scale,
            lineHeight: body.lineHeight * scale,
            paddingVertical: theme.space[3],
            ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
          }}
        />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        <FilterChip label={sportLabel} active={!!filter.sport || !!filter.skill} onPress={() => setSheet('sport')} />
        <FilterChip label={filter.role ? ROLE_LABEL[filter.role] : 'Role'} active={!!filter.role} onPress={() => setSheet('role')} />
        <FilterChip label={filter.maxMiles ? `Within ${filter.maxMiles} mi` : 'Distance'} active={!!filter.maxMiles} onPress={() => setSheet('distance')} />
        {filter.sport || filter.skill || filter.role || filter.maxMiles ? (
          <FilterChip label="Clear" active={false} onPress={() => setFilter((f) => ({ ...EMPTY, query: f.query }))} />
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
        <Segment label="List" icon="list-outline" active={view === 'list'} onPress={() => setView('list')} />
        <Segment
          label="Map"
          icon="map-outline"
          active={view === 'map'}
          onPress={() => {
            setView('map');
            void ensureOrigin();
          }}
        />
      </View>
      {error ? (
        <AppText variant="bodySmall" color="secondary">
          {error}
        </AppText>
      ) : null}
    </View>
  );

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <Stack.Screen
        options={{
          title: 'Find people',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Your directory profile"
              hitSlop={theme.space[3]}
              onPress={() => router.push('/directory/profile')}
              style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="person-circle-outline" size={theme.space[7]} color={theme.color.icon.primary} />
            </Pressable>
          ),
        }}
      />
      {view === 'map' ? (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[4] }}>{header}</View>
          {loading && people.length === 0 ? <ActivityIndicator style={{ marginTop: theme.space[6] }} color={theme.color.icon.secondary} /> : null}
          <DirectoryMap people={people} origin={origin} onOpen={open} />
        </View>
      ) : (
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={people}
          keyExtractor={(p) => p.userId}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: theme.space[5], gap: theme.space[3], flexGrow: 1 }}
          renderItem={({ item }) => <PersonRow person={item} onPress={() => open(item)} />}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator style={{ marginTop: theme.space[6] }} color={theme.color.icon.secondary} />
            ) : error ? null : (
              <Card style={{ alignItems: 'center', gap: theme.space[2] }}>
                <AppText variant="heading" align="center">
                  No one matches yet
                </AppText>
                <AppText color="secondary" align="center">
                  Try fewer filters or a wider distance. The directory only shows people who chose to be listed.
                </AppText>
              </Card>
            )
          }
        />
      )}

      <Sheet visible={sheet === 'sport'} onClose={() => setSheet(null)}>
        <AppText variant="heading">Sport and skill</AppText>
        <ChipGrid
          options={[{ value: '', label: 'Any sport' }, ...SPORTS.map((s) => ({ value: s, label: s }))]}
          value={filter.sport ?? ''}
          onChange={(v) => setFilter((f) => ({ ...f, sport: (v || null) as Sport | null }))}
        />
        <ChipGrid
          options={[{ value: '', label: 'Any skill' }, ...SKILLS.map((s) => ({ value: s, label: SKILL_LABEL[s] }))]}
          value={filter.skill ?? ''}
          onChange={(v) => setFilter((f) => ({ ...f, skill: (v || null) as Skill | null }))}
        />
        <Button label="Done" onPress={() => setSheet(null)} />
      </Sheet>

      <Sheet visible={sheet === 'role'} onClose={() => setSheet(null)}>
        <AppText variant="heading">Role</AppText>
        <OptionList
          options={[{ value: 'any', label: 'Anyone' }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))]}
          value={filter.role ?? 'any'}
          onChange={(v) => {
            setFilter((f) => ({ ...f, role: v === 'any' ? null : (v as DirectoryFilter['role']) }));
            setSheet(null);
          }}
        />
      </Sheet>

      <Sheet visible={sheet === 'distance'} onClose={() => setSheet(null)}>
        <AppText variant="heading">Distance</AppText>
        <AppText variant="bodySmall" color="secondary">
          {mine?.latitude != null
            ? `Measured from your directory area${mine.areaName ? ` (${mine.areaName})` : ''}.`
            : 'Measured from your approximate location. Set an area in your directory profile to use that instead.'}
        </AppText>
        <OptionList
          options={[{ value: 'any', label: 'Any distance' }, ...DISTANCES_MI.map((d) => ({ value: String(d), label: `Within ${d} miles` }))]}
          value={filter.maxMiles ? String(filter.maxMiles) : 'any'}
          onChange={async (v) => {
            if (v === 'any') {
              setFilter((f) => ({ ...f, maxMiles: null }));
              setSheet(null);
              return;
            }
            const ok = await ensureOrigin();
            if (ok) setFilter((f) => ({ ...f, maxMiles: Number(v) }));
            setSheet(null);
          }}
        />
        {locating ? <ActivityIndicator color={theme.color.icon.secondary} /> : null}
      </Sheet>
    </Screen>
  );
}

function PersonRow({ person: p, onPress }: { person: DirectoryPerson; onPress: () => void }) {
  const theme = useTheme();
  const sports = p.sports.map((s) => s.sport).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.displayName}, ${ROLE_LABEL[p.role]}. ${sports}. ${p.areaName}${p.distanceKm !== null ? `, ${formatMiles(p.distanceKm)} away` : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        padding: theme.space[4],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.subtle,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
      })}
    >
      <Avatar name={p.displayName} uri={p.avatarUrl} size="md" />
      <View style={{ flex: 1, gap: theme.space[1], minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[2] }}>
          <AppText variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {p.displayName}
          </AppText>
          <AppText variant="caption" color="secondary">
            {ROLE_LABEL[p.role]}
          </AppText>
        </View>
        {sports ? (
          <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
            {sports}
          </AppText>
        ) : null}
        <AppText variant="caption" color="tertiary" numberOfLines={1}>
          {[p.areaName, p.distanceKm !== null ? formatMiles(p.distanceKm) : null].filter(Boolean).join(' · ')}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
    </Pressable>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        paddingHorizontal: theme.space[4],
        minHeight: theme.layout.minTouchTarget - theme.space[2],
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.thin,
        borderColor: active ? theme.color.surface.inverse : theme.color.border.default,
        backgroundColor: active ? theme.color.surface.inverse : pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
      })}
    >
      <AppText variant="label" color={active ? 'inverse' : 'primary'}>
        {label}
      </AppText>
      <Ionicons name="chevron-down" size={theme.space[4]} color={active ? theme.color.icon.inverse : theme.color.icon.secondary} />
    </Pressable>
  );
}

function Segment({ label, icon, active, onPress }: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[2],
        minHeight: theme.layout.minTouchTarget - theme.space[2],
        borderRadius: theme.radius.md,
        backgroundColor: active ? theme.color.surface.inverse : theme.color.surface.sunken,
      }}
    >
      <Ionicons name={icon} size={theme.space[5]} color={active ? theme.color.icon.inverse : theme.color.icon.primary} />
      <AppText variant="label" color={active ? 'inverse' : 'primary'}>
        {label}
      </AppText>
    </Pressable>
  );
}
