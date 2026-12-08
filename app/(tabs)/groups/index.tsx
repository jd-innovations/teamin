import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, TextInput, View } from 'react-native';

import { AppText, Button, Card, CategoryChips, GroupCard, PendingJoinRequests, Screen } from '@/components';
import { normalizeJoinCode, useGroups } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { useMessages } from '@/lib/messages';
import { useFontScale, useTheme } from '@/theme';

export default function GroupsScreen() {
  const theme = useTheme();
  const { myGroups, isLoading, error, refresh } = useGroups();
  const { conversations } = useMessages();
  const [sport, setSport] = useState<string | null>(null);

  const unreadByGroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of conversations) if (c.groupId) map.set(c.groupId, c.unreadCount);
    return map;
  }, [conversations]);

  const sports = useMemo(() => {
    const seen = new Map<string, string>();
    for (const g of myGroups) seen.set(g.sport, g.sport);
    return [...seen.values()].sort().map((name) => ({ id: name, name }));
  }, [myGroups]);

  const visibleGroups = useMemo(() => (sport ? myGroups.filter((g) => g.sport === sport) : myGroups), [myGroups, sport]);

  return (
    <Screen background="secondary" scroll={false} padded={false}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={visibleGroups}
        keyExtractor={(g) => g.id}
        renderItem={({ item }) => <GroupCard group={item} unreadCount={unreadByGroup.get(item.id) ?? 0} />}
        ItemSeparatorComponent={() => <View style={{ height: theme.space[3] }} />}
        contentContainerStyle={{ padding: theme.space[5], flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ marginBottom: theme.space[5] }}>
            <FindPeopleRow />
            <JoinBar />
            <PendingJoinRequests />
            {sports.length > 1 ? (
              <View style={{ marginHorizontal: -theme.space[5], marginTop: theme.space[5] }}>
                <CategoryChips categories={sports} value={sport} onChange={setSport} />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <Loading />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : sport ? (
            <Card>
              <AppText color="secondary" align="center">
                No {sport.toLowerCase()} teams.
              </AppText>
            </Card>
          ) : (
            <EmptyState />
          )
        }
        refreshControl={
          <RefreshControl refreshing={isLoading && myGroups.length > 0} onRefresh={refresh} tintColor={theme.color.icon.secondary} />
        }
      />
    </Screen>
  );
}

/**
 * Inline "enter a code to join" search bar. Submits straight from the list
 * screen (no modal) since that is the primary way most members join a team;
 * /groups/join still exists as a directly-linkable route.
 */
function JoinBar() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const router = useRouter();
  const { joinByCode } = useGroups();

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const body = theme.typography.body;

  async function onSubmit() {
    if (busy) return;
    const normalized = normalizeJoinCode(code);
    if (normalized.length < 4) {
      setError('Enter the code your coach or organizer shared.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await joinByCode(normalized);
      if (!result.ok && (result.reason === 'requested' || result.reason === 'already_requested')) {
        haptics.success();
        setCode('');
        router.push({ pathname: '/groups/requested', params: { groupId: result.groupId, name: result.groupName } });
        return;
      }
      if (!result.ok) {
        haptics.error();
        setError(
          result.reason === 'already_member'
            ? 'You are already a member of that team.'
            : result.reason === 'rate_limited'
              ? 'Too many wrong codes. Wait an hour and try again.'
              : `No team matches ${normalized}. Check each character (B or 8, S or 5, Z or 2) and try again.`,
        );
        return;
      }
      setCode('');
      router.push({ pathname: '/groups/[id]', params: { id: result.group.id } });
    } catch {
      haptics.error();
      setError('Could not join right now. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingLeft: theme.space[4],
          paddingRight: theme.space[2],
          backgroundColor: theme.color.surface.card,
          borderRadius: theme.radius.full,
          borderWidth: theme.borderWidth.thin,
          borderColor: error ? theme.color.border.strong : theme.color.border.default,
          minHeight: theme.layout.minTouchTarget + theme.space[2],
        }}
      >
        <Ionicons name="search" size={theme.space[6]} color={theme.color.icon.secondary} />
        <TextInput
          value={code}
          onChangeText={(t) => {
            setCode(t.toUpperCase());
            if (error) setError(undefined);
          }}
          placeholder="Enter group code to join"
          placeholderTextColor={theme.color.text.tertiary}
          accessibilityLabel="Enter group code to join"
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => void onSubmit()}
          // react-native-web does not reliably fire onSubmitEditing for Enter on a
          // single-line TextInput; handle the keydown directly as a fallback.
          onKeyPress={(e) => {
            if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter') void onSubmit();
          }}
          style={{
            flex: 1,
            color: theme.color.text.primary,
            fontSize: body.fontSize * scale,
            lineHeight: body.lineHeight * scale,
            paddingVertical: theme.space[3],
            ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Join team"
          onPress={() => void onSubmit()}
          disabled={busy}
          style={({ pressed }) => ({
            width: theme.layout.minTouchTarget,
            height: theme.layout.minTouchTarget,
            borderRadius: theme.radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.color.action.primary.backgroundPressed : theme.color.action.primary.background,
            opacity: busy ? theme.opacity.disabled : 1,
          })}
        >
          {busy ? (
            <ActivityIndicator size="small" color={theme.color.icon.inverse} />
          ) : (
            <Ionicons name="arrow-forward" size={theme.space[6]} color={theme.color.icon.inverse} />
          )}
        </Pressable>
      </View>
      {/* Announced and easy to spot: a quiet caption here read as "nothing happened". */}
      {error ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2], marginTop: theme.space[3], marginHorizontal: theme.space[4] }}
        >
          <Ionicons name="alert-circle" size={theme.space[6]} color={theme.color.icon.primary} />
          <AppText variant="bodySmall" style={{ flex: 1 }}>
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function Loading() {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: theme.space[9], alignItems: 'center' }}>
      <ActivityIndicator color={theme.color.icon.secondary} />
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
      <AppText variant="heading" align="center">
        Could not load groups
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {message}
      </AppText>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

function EmptyState() {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
      <AppText variant="heading" align="center">
        No groups yet
      </AppText>
      <AppText color="secondary" align="center">
        Create a group for your team, or join one with a code above.
      </AppText>
    </Card>
  );
}

/** Entry to the directory: find players, coaches and organizers nearby. */
function FindPeopleRow() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/directory')}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[4],
        marginBottom: theme.space[4],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.subtle,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.surface.card,
      })}
    >
      <Ionicons name="search-outline" size={theme.space[6]} color={theme.color.icon.primary} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">Find players and coaches</AppText>
        <AppText variant="bodySmall" color="secondary">
          Search the directory by sport, skill and distance.
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
    </Pressable>
  );
}
