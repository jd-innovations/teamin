import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, View } from 'react-native';

import {
  ActionMenu,
  AppText,
  Avatar,
  Button,
  Card,
  EventCard,
  GroupActionGrid,
  InviteSheet,
  AutoRemindSection,
  JoinRequestsSection,
  Location,
  LocationPicker,
  MemberRow,
  ReportSheet,
  resolveLocation,
  Screen,
  Sheet,
  TeamSetupCard,
  TextField,
  type GroupAction,
  type PickedLocation,
} from '@/components';
import { GroupAnnouncements, GroupFiles, GroupRecord } from '@/components/GroupTeamTools';
import { useEvents } from '@/lib/events';
import { membershipErrorText, useGroups, type GroupLocationInput, type GroupMember } from '@/lib/groups';
import { uploadGroupCover } from '@/lib/groupPhoto';
import { haptics } from '@/lib/haptics';
import { sizedImageUrl } from '@/lib/imageSize';
import { imageUploadErrorText } from '@/lib/imageUpload';
import { useMessages } from '@/lib/messages';
import { moderationErrorText } from '@/lib/moderation';
import { useSafety } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { hideSetup, markInviteShared, needsSetup, setupSteps, useSetupFlags } from '@/lib/teamSetup';
import { teamTintOf } from '@/lib/teamTint';
import { canManage, teamToolsErrorText } from '@/lib/teamTools';
import { useTheme } from '@/theme';

/** Fixed height of the cover photo/fallback block, shared with the scroll-to-members offset below. */
function coverHeightOf(theme: ReturnType<typeof useTheme>): number {
  return theme.space[11] * 3;
}

export default function GroupDetailScreen() {
  const theme = useTheme();
  // `open` comes from the Home shortcuts: show the invite sheet or start an announcement right away.
  const { id, open } = useLocalSearchParams<{ id: string; open?: 'invite' | 'announce' }>();
  const { getGroup, getMembers, setCoverImage, setLocation, setMemberRole, removeMember, leaveGroup, deleteGroup, regenerateJoinCode } = useGroups();
  const { user } = useSession();
  const { conversations, refreshConversations } = useMessages();
  const { events, refresh: refreshEvents } = useEvents();
  const router = useRouter();

  const [editingLocation, setEditingLocation] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(open === 'invite');
  const [reportingGroup, setReportingGroup] = useState(false);
  const { report } = useSafety();
  const [confirm, setConfirm] = useState<
    { kind: 'admin' | 'remove'; member: GroupMember } | { kind: 'leave' | 'delete' } | null
  >(null);
  const [memberMenu, setMemberMenu] = useState<GroupMember | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const membersOffset = useRef(0);

  const group = getGroup(id);
  const members = group ? getMembers(group.id) : [];
  const setupFlags = useSetupFlags(group ? [group.id] : []);

  if (!group) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Group' }} />
        <Card>
          <AppText variant="heading">Group not found</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            It may have been removed, or the link is wrong.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const isAdmin = group.myRole === 'admin';
  const isManager = canManage(group.myRole);
  const roleLabel = isAdmin ? "You're admin" : group.myRole === 'manager' ? "You're a co-manager" : group.myRole === 'member' ? "You're a member" : null;
  const groupId = group.id;

  function openProfile(member: GroupMember) {
    router.push({ pathname: '/profile/[id]', params: { id: member.userId } });
  }

  /** After leaving or deleting: go back to Groups and drop the group's chat and events. */
  function afterGone() {
    router.replace('/groups');
    void refreshConversations();
    void refreshEvents();
  }

  async function runConfirm() {
    if (!confirm) return;
    if (confirm.kind === 'admin') await setMemberRole(groupId, confirm.member.userId, 'admin');
    else if (confirm.kind === 'remove') await removeMember(groupId, confirm.member.userId);
    else if (confirm.kind === 'leave') {
      await leaveGroup(groupId);
      afterGone();
    } else {
      await deleteGroup(groupId);
      afterGone();
    }
  }

  const otherAdmins = members.filter((m) => m.role === 'admin' && m.userId !== user.id).length;
  const soleMember = group.memberCount === 1 && group.myRole !== null;

  async function changeRole(member: GroupMember, role: 'member' | 'manager') {
    setRoleError(null);
    try {
      await setMemberRole(groupId, member.userId, role);
      haptics.success();
    } catch (e) {
      haptics.error();
      setRoleError(teamToolsErrorText(e));
    }
  }
  const memberLabel = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;

  const groupConversation = conversations.find((c) => c.groupId === group.id);
  const upcomingEvent = events
    .filter((e) => e.groupId === group.id && new Date(e.startsAt).getTime() >= Date.now() - 3_600_000)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];

  // "Finish setting up" for a new team you organize (lib/teamSetup.ts); any event on its schedule counts.
  const hasEvent = events.some((e) => e.groupId === group.id);
  const inviteShared = setupFlags.invited.has(group.id);
  const setup = setupSteps({ memberCount: group.memberCount, hasEvent, inviteShared });
  const showSetup =
    setupFlags.ready &&
    !setupFlags.hidden.has(group.id) &&
    needsSetup({ createdAt: group.createdAt, memberCount: group.memberCount, hasEvent, canManage: isManager, inviteShared });

  const actions: GroupAction[] = [
    {
      key: 'chat',
      icon: 'chatbubble-outline',
      label: 'Chat',
      disabled: !groupConversation,
      onPress: () => {
        if (groupConversation) router.push({ pathname: '/conversations/[id]', params: { id: groupConversation.id } });
      },
    },
    {
      key: 'schedule',
      icon: 'calendar-outline',
      label: 'Schedule',
      onPress: () => router.push('/schedule'),
    },
    {
      key: 'members',
      icon: 'people-outline',
      label: 'Members',
      onPress: () => scrollRef.current?.scrollTo({ y: coverHeightOf(theme) + membersOffset.current - theme.space[5], animated: true }),
    },
  ];

  return (
    <Screen ref={scrollRef} background="secondary" padded={false}>
      <Stack.Screen options={{ headerShown: false }} />
      <CoverHeader
        group={group}
        isAdmin={isAdmin}
        onBack={() => router.back()}
        onInvite={group.myRole ? () => setInviteOpen(true) : undefined}
        onUploaded={(url) => setCoverImage(group.id, url)}
      />

      <View style={{ padding: theme.space[5], gap: theme.space[6] }}>
        <View style={{ gap: theme.space[1] }}>
          <AppText variant="title">{group.name}</AppText>
          <AppText color="secondary">
            {memberLabel}
            {roleLabel ? ` · ${roleLabel}` : ''}
          </AppText>
        </View>

        <GroupActionGrid actions={actions} />

        {showSetup ? (
          <TeamSetupCard
            variant="full"
            steps={setup}
            onStep={(key) =>
              key === 'event' ? router.push({ pathname: '/events/create', params: { groupId: group.id } }) : setInviteOpen(true)
            }
            onHide={() => hideSetup(group.id)}
          />
        ) : null}

        {isSupabaseConfigured ? <GroupAnnouncements groupId={group.id} myId={user.id} members={members} canPost={isManager} startComposing={open === 'announce'} /> : null}

        {group.description || isAdmin ? (
          <View style={{ gap: theme.space[3] }}>
            <Card>
              <AppText color={group.description ? 'primary' : 'secondary'}>
                {group.description || 'Add practice times, what to bring, or anything new members should know.'}
              </AppText>
            </Card>
            {isAdmin ? (
              <Button
                label={group.description ? 'Edit group' : 'Add description'}
                variant="secondary"
                size="sm"
                onPress={() => router.push({ pathname: '/groups/edit/[id]', params: { id: group.id } })}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        ) : null}

        {group.locationName || isAdmin ? (
          <View style={{ gap: theme.space[3] }}>
            <SectionTitle>Home location</SectionTitle>
            {group.locationName ? (
              <Location name={group.locationName} address="" latitude={group.latitude} longitude={group.longitude} />
            ) : (
              <Card>
                <AppText color="secondary">Add the field, gym or park where the group usually meets.</AppText>
              </Card>
            )}
            {isAdmin ? (
              <Button
                label={group.locationName ? 'Change location' : 'Add location'}
                variant="secondary"
                size="sm"
                onPress={() => setEditingLocation(true)}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        ) : null}

        {upcomingEvent ? (
          <View style={{ gap: theme.space[3] }}>
            <SectionTitle>Upcoming</SectionTitle>
            <EventCard event={upcomingEvent} groupName={group.name} />
          </View>
        ) : null}

        {isSupabaseConfigured ? <GroupRecord groupId={group.id} /> : null}

        {isSupabaseConfigured ? <GroupFiles groupId={group.id} myId={user.id} canEdit={isManager} /> : null}

        {group.myRole ? <JoinCodeCard code={group.joinCode} onInvite={() => setInviteOpen(true)} /> : null}

        {isManager ? <AutoRemindSection groupId={group.id} on={group.autoRemind ?? false} /> : null}

        {isAdmin && isSupabaseConfigured ? (
          <JoinRequestsSection groupId={group.id} joinCode={group.joinCode} approveMembers={group.approveMembers ?? false} />
        ) : null}

        <View
          style={{ gap: theme.space[3] }}
          onLayout={(e) => {
            membersOffset.current = e.nativeEvent.layout.y;
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionTitle>{`Members · ${group.memberCount}`}</SectionTitle>
            <AvatarStack members={members} />
          </View>
          <Card padded={false}>
            {members.map((member, index) => (
              <MemberRow
                key={member.userId}
                member={member}
                isCurrentUser={member.userId === user.id}
                showDivider={index < members.length - 1}
                // Admins get role options for other non-admin members; everyone else opens the profile.
                onPress={() => (isAdmin && member.userId !== user.id && member.role !== 'admin' ? setMemberMenu(member) : openProfile(member))}
              />
            ))}
          </Card>
          {isAdmin ? (
            <AppText variant="caption" color="tertiary">
              Tap a member to make them a co-manager or admin, or to remove them. Co-managers run the schedule, scores, attendance, sign-ups, files and announcements.
            </AppText>
          ) : null}
          {roleError ? <AppText variant="bodySmall">{roleError}</AppText> : null}
        </View>

        <ActionMenu
          visible={memberMenu !== null}
          title={memberMenu?.displayName}
          options={
            memberMenu
              ? [
                  { label: 'View profile', onPress: () => openProfile(memberMenu) },
                  memberMenu.role === 'manager'
                    ? { label: 'Remove co-manager', onPress: () => void changeRole(memberMenu, 'member') }
                    : { label: 'Make co-manager', onPress: () => void changeRole(memberMenu, 'manager') },
                  { label: 'Make admin', onPress: () => setConfirm({ kind: 'admin', member: memberMenu }) },
                  { label: 'Remove from group', destructive: true, onPress: () => setConfirm({ kind: 'remove', member: memberMenu }) },
                ]
              : []
          }
          onClose={() => setMemberMenu(null)}
        />

        {group.myRole === null ? (
          <AppText variant="bodySmall" color="tertiary">
            You are not a member of this group.
          </AppText>
        ) : soleMember && isAdmin ? (
          <Button label="Delete group" variant="secondary" onPress={() => setConfirm({ kind: 'delete' })} />
        ) : (
          <Button label="Leave group" variant="secondary" onPress={() => setConfirm({ kind: 'leave' })} />
        )}
        {group.myRole && !isAdmin && isSupabaseConfigured ? (
          <Button label="Report group" variant="ghost" size="sm" onPress={() => setReportingGroup(true)} />
        ) : null}
      </View>

      <ReportSheet
        visible={reportingGroup}
        title={`Report ${group.name}`}
        target="group"
        onClose={() => setReportingGroup(false)}
        onSubmit={(input) => report({ type: 'group', id: group.id }, input)}
      />

      {group.myRole ? (
        <InviteSheet
          visible={inviteOpen}
          onClose={() => setInviteOpen(false)}
          groupName={group.name}
          code={group.joinCode}
          onNewCode={isAdmin && isSupabaseConfigured ? async () => void (await regenerateJoinCode(group.id)) : undefined}
          onShared={isManager ? () => markInviteShared(group.id) : undefined}
          onChangeCode={isAdmin && isSupabaseConfigured ? () => router.push({ pathname: '/groups/code/[id]', params: { id: group.id } }) : undefined}
          approveMembers={group.approveMembers ?? false}
        />
      ) : null}

      <ConfirmSheet
        visible={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        {...(confirm?.kind === 'admin'
          ? {
              title: `Make ${confirm.member.displayName} an admin?`,
              body: "Admins can change group settings, roles and the join code, and remove members. Admins can't be removed or changed later, so only choose someone you trust.",
              confirmLabel: 'Make admin',
            }
          : confirm?.kind === 'remove'
            ? {
                title: `Remove ${confirm.member.displayName}?`,
                body: 'They leave the group and its chat. They can rejoin with the code or a link unless you make a new code.',
                confirmLabel: 'Remove',
              }
            : confirm?.kind === 'delete'
              ? {
                  title: `Delete ${group.name}?`,
                  body: "You're the only member. Deleting removes the group, its chat, schedule, announcements and files for good.",
                  confirmLabel: 'Delete group',
                }
              : isAdmin && otherAdmins === 0
                ? {
                    title: "You're the only admin",
                    body: 'Make someone else an admin before you leave: tap them in the member list and choose Make admin.',
                    confirmLabel: undefined,
                  }
                : {
                    title: `Leave ${group.name}?`,
                    body: "You'll leave the group's chat and schedule. You can rejoin with the code or a link.",
                    confirmLabel: 'Leave group',
                  })}
      />

      {isAdmin ? (
        <GroupLocationSheet
          visible={editingLocation}
          group={group}
          onClose={() => setEditingLocation(false)}
          onSave={async (location) => {
            await setLocation(group.id, location);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** A yes/no sheet for membership changes; shows the server's reason if it refuses. */
function ConfirmSheet({
  visible,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  body: string;
  /** Omitted: an explanation only, with an OK button. */
  confirmLabel?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) setError(null);
  }, [visible]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      haptics.success();
      onClose();
    } catch (e) {
      haptics.error();
      setError(membershipErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">{title}</AppText>
      <AppText color="secondary">{body}</AppText>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      {confirmLabel ? <Button label={confirmLabel} variant="destructive" onPress={() => void confirm()} loading={busy} /> : null}
      <Button label={confirmLabel ? 'Cancel' : 'OK'} variant="ghost" onPress={onClose} disabled={busy} />
    </Sheet>
  );
}

/** Admin-only: set, change or clear the group's home location. */
function GroupLocationSheet({
  visible,
  group,
  onClose,
  onSave,
}: {
  visible: boolean;
  group: { locationName: string; latitude: number | null; longitude: number | null };
  onClose: () => void;
  onSave: (location: GroupLocationInput) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [mapRemoved, setMapRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start from the saved location each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setName(group.locationName);
    setPicked(
      group.latitude !== null && group.longitude !== null
        ? { coords: { latitude: group.latitude, longitude: group.longitude }, query: group.locationName.trim() }
        : null,
    );
    setMapRemoved(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const coords = await resolveLocation(name, picked, mapRemoved);
      await onSave({ locationName: name, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null });
      onClose();
    } catch (e) {
      setError(moderationErrorText(e) ?? 'Could not save the location. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">Home location</AppText>
      <TextField label="Place or address" placeholder="Riverside Park, Austin" value={name} onChangeText={setName} autoCapitalize="words" />
      <LocationPicker
        query={name}
        name={name.trim()}
        value={picked}
        onChange={(value) => {
          setPicked(value);
          setMapRemoved(value === null);
        }}
      />
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label="Save" onPress={() => void save()} loading={busy} />
      <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
    </Sheet>
  );
}

function CoverHeader({
  group,
  isAdmin,
  onBack,
  onInvite,
  onUploaded,
}: {
  group: { id: string; name: string; sport: string; coverImageUrl: string | null };
  isAdmin: boolean;
  onBack: () => void;
  /** Members only: opens the invite sheet (QR code, link, code). */
  onInvite?: () => void;
  onUploaded: (url: string) => Promise<unknown>;
}) {
  const theme = useTheme();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function pickAndUpload() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [16, 9] });
    if (result.canceled || !result.assets[0]) return;
    setUploading(true);
    setUploadError(null);
    try {
      const url = await uploadGroupCover(result.assets[0].uri, group.id);
      await onUploaded(url);
      haptics.success();
    } catch (e) {
      // The cover stays as it was; say why.
      haptics.error();
      setUploadError(imageUploadErrorText(e));
    } finally {
      setUploading(false);
    }
  }

  const canEditCover = isAdmin && isSupabaseConfigured;
  const coverHeight = coverHeightOf(theme);

  return (
    <View style={{ height: coverHeight, backgroundColor: teamTintOf(group.id, theme.color.teamTint) ?? theme.color.surface.inverse }}>
      {group.coverImageUrl ? (
        <Image source={{ uri: sizedImageUrl(group.coverImageUrl, 'large') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
      ) : null}

      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={{
          position: 'absolute',
          top: theme.space[4],
          left: theme.space[4],
          width: theme.layout.minTouchTarget,
          height: theme.layout.minTouchTarget,
          borderRadius: theme.radius.full,
          backgroundColor: theme.color.overlay,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="chevron-back" size={theme.space[6]} color={theme.color.icon.onOverlay} />
      </Pressable>

      {onInvite ? (
        <Pressable
          onPress={onInvite}
          accessibilityRole="button"
          accessibilityLabel="Invite people"
          style={({ pressed }) => ({
            position: 'absolute',
            top: theme.space[4],
            right: theme.space[4],
            width: theme.layout.minTouchTarget,
            height: theme.layout.minTouchTarget,
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.overlay,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? theme.opacity.disabled : 1,
          })}
        >
          <Ionicons name="qr-code-outline" size={theme.space[5]} color={theme.color.icon.onOverlay} />
        </Pressable>
      ) : null}

      <View
        style={{
          position: 'absolute',
          bottom: theme.space[4],
          left: theme.space[4],
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[1],
          borderRadius: theme.radius.sm,
          backgroundColor: theme.color.overlay,
        }}
      >
        <AppText variant="caption" color="onOverlay">
          {group.sport.toUpperCase()}
        </AppText>
      </View>

      {uploadError ? (
        <Pressable
          accessibilityRole="alert"
          accessibilityLabel={`${uploadError} Dismiss`}
          onPress={() => setUploadError(null)}
          style={{
            position: 'absolute',
            top: theme.space[4],
            left: theme.space[4] + theme.layout.minTouchTarget + theme.space[3],
            right: theme.space[4] + theme.layout.minTouchTarget + theme.space[3],
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[2],
            borderRadius: theme.radius.md,
            backgroundColor: theme.color.overlay,
          }}
        >
          <AppText variant="bodySmall" color="onOverlay">
            {uploadError}
          </AppText>
        </Pressable>
      ) : null}

      {canEditCover ? (
        <Pressable
          onPress={() => void pickAndUpload()}
          disabled={uploading}
          accessibilityRole="button"
          accessibilityLabel="Change cover photo"
          style={{
            position: 'absolute',
            bottom: theme.space[4],
            right: theme.space[4],
            width: theme.layout.minTouchTarget,
            height: theme.layout.minTouchTarget,
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.overlay,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: uploading ? theme.opacity.disabled : 1,
          }}
        >
          <Ionicons name="camera-outline" size={theme.space[6]} color={theme.color.icon.onOverlay} />
        </Pressable>
      ) : null}
    </View>
  );
}

function AvatarStack({ members }: { members: { userId: string; displayName: string; avatarUrl: string | null }[] }) {
  const theme = useTheme();
  const shown = members.slice(0, 4);
  const overflow = members.length - shown.length;

  return (
    <View style={{ flexDirection: 'row' }}>
      {shown.map((member, index) => (
        <View key={member.userId} style={{ marginLeft: index === 0 ? 0 : -theme.space[3] }}>
          <Avatar name={member.displayName} uri={member.avatarUrl} size="sm" />
        </View>
      ))}
      {overflow > 0 ? (
        <View
          style={{
            marginLeft: -theme.space[3],
            width: theme.space[8],
            height: theme.space[8],
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.surface.sunken,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="caption" color="secondary">{`+${overflow}`}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Every member: the join code with Copy, and Invite people (QR code, Messages, share sheet). */
function JoinCodeCard({ code, onInvite }: { code: string; onInvite: () => void }) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <Card>
      <AppText variant="label" color="secondary">
        JOIN CODE
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space[4], marginTop: theme.space[2] }}>
        <AppText variant="display" accessibilityLabel={`Join code ${code.split('').join(' ')}`}>
          {code}
        </AppText>
        <Button
          label={copied ? 'Copied' : 'Copy'}
          variant="secondary"
          size="sm"
          onPress={async () => {
            await Clipboard.setStringAsync(code);
            setCopied(true);
          }}
        />
      </View>
      <AppText variant="bodySmall" color="tertiary" style={{ marginTop: theme.space[3], marginBottom: theme.space[4] }}>
        Share this code, a link or a QR code so players and parents can join.
      </AppText>
      <Button label="Invite people" icon="qr-code-outline" onPress={onInvite} />
    </Card>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary">
      {children.toUpperCase()}
    </AppText>
  );
}
