import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';

import {
  AppText,
  Avatar,
  BlockUserSheet,
  Button,
  LocationPicker,
  MenuHint,
  MessageBubble,
  MessageMenu,
  ReportSheet,
  Screen,
  Sheet,
  TextField,
  resolveLocation,
  type MessageMenuAction,
  type PickedLocation,
} from '@/components';
import { formatChatSeparator, formatReadReceipt } from '@/lib/format';
import { useConversation, useMessages, type Message } from '@/lib/messages';
import { useSafety, type BlockedUser } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { useFontScale, useTheme } from '@/theme';

/** A separator goes in when the day changes or after an hour's gap. */
const GAP_MS = 60 * 60_000;

type Row = { key: string; message?: Message; separator?: string; continued?: boolean; receipt?: string };

export default function ConversationScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { conversations, send, sendPhoto, sendSpot, retry, setConversationState, toggleReaction, deleteMessage, report, notifyTyping, realtimeConnected } =
    useMessages();
  const { messages, reactions, readMarkers, isLoading, hasMore, loadingOlder, loadOlder, typing } = useConversation(id);
  const { block, reportUser } = useSafety();
  const router = useRouter();

  const conversation = conversations.find((c) => c.id === id);
  const [draft, setDraft] = useState('');
  const [reporting, setReporting] = useState<Message | null>(null);
  const [blocking, setBlocking] = useState<BlockedUser | null>(null);
  const [reportingUser, setReportingUser] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [meetupOpen, setMeetupOpen] = useState(false);
  const [viewing, setViewingPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Direct chats: the other person, for the header and the report / block options.
  const otherUser: BlockedUser | null =
    conversation?.type === 'direct' && conversation.otherUserId
      ? { id: conversation.otherUserId, displayName: conversation.title, avatarUrl: null }
      : null;
  const otherUserId = otherUser?.id;
  const title = conversation?.title ?? 'Conversation';

  // Newest first for the inverted list, with day/gap separators and a receipt under my latest message.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const otherRead = otherUserId ? readMarkers[otherUserId] : undefined;
    const lastMine = [...messages].reverse().find((m) => m.senderId === user.id && !m.status && !m.deletedAt);
    messages.forEach((m, i) => {
      const prev = messages[i - 1];
      const gap =
        !prev ||
        new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GAP_MS ||
        new Date(m.createdAt).toDateString() !== new Date(prev.createdAt).toDateString();
      if (gap) out.push({ key: `sep-${m.clientId ?? m.id}`, separator: formatChatSeparator(m.createdAt) });
      const continued = !gap && !!prev && prev.senderId === m.senderId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
      const receipt = otherUserId && m === lastMine ? (otherRead && otherRead >= m.createdAt ? formatReadReceipt(otherRead) : 'Delivered') : undefined;
      out.push({ key: m.clientId ?? m.id, message: m, continued, receipt });
    });
    return out.reverse();
  }, [messages, readMarkers, otherUserId, user.id]);

  function onSend() {
    if (!draft.trim()) return;
    send(id, draft);
    setDraft('');
  }

  async function pickPhoto() {
    setShareOpen(false);
    setPhotoError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPhotoError('Allow photo access in Settings to share a photo.');
      return;
    }
    // quality < 1 makes iOS re-encode to JPEG, which drops location metadata.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, exif: false });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) sendPhoto(id, { uri: asset.uri, width: asset.width, height: asset.height });
  }

  function actionsFor(message: Message): MessageMenuAction[] {
    const base: MessageMenuAction[] = [{ key: 'react', label: 'React' }];
    if ((message.kind ?? 'text') === 'text') base.push({ key: 'copy', label: 'Copy' });
    if (message.senderId === user.id) base.push({ key: 'delete', label: 'Delete', destructive: true });
    else {
      base.push({ key: 'report', label: 'Report', destructive: true });
      base.push({ key: 'block', label: `Block ${message.senderName}`, destructive: true });
    }
    return base;
  }

  async function onAction(message: Message, key: MessageMenuAction['key'], emoji?: string) {
    if (key === 'react' && emoji) await toggleReaction(message, emoji);
    if (key === 'copy') await Clipboard.setStringAsync(message.body);
    if (key === 'delete') await deleteMessage(message);
    if (key === 'report') setReporting(message);
    if (key === 'block') setBlocking({ id: message.senderId, displayName: message.senderName, avatarUrl: message.senderAvatarUrl });
  }

  const body = theme.typography.body;
  const canSend = draft.trim().length > 0;

  return (
    <Screen scroll={false} padded={false} edges={['bottom']}>
      <Stack.Screen
        options={{
          title,
          headerTitle: () => (
            <Pressable
              accessibilityRole={conversation?.groupId ? 'button' : undefined}
              accessibilityLabel={conversation?.groupId ? `${title}. View group` : title}
              disabled={!conversation?.groupId}
              onPress={() => conversation?.groupId && router.push({ pathname: '/groups/[id]', params: { id: conversation.groupId } })}
              style={{ alignItems: 'center', gap: theme.space[1] }}
            >
              <Avatar name={title} uri={null} size="sm" />
              <AppText variant="caption" numberOfLines={1}>
                {conversation?.groupId ? `${title} ›` : title}
              </AppText>
            </Pressable>
          ),
          headerRight: conversation
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Conversation options"
                  hitSlop={theme.space[3]}
                  onPress={() => setOptionsOpen(true)}
                  style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="ellipsis-horizontal" size={theme.space[7]} color={theme.color.icon.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={theme.space[11] + theme.space[8]}>
        {isLoading && messages.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.color.icon.secondary} />
          </View>
        ) : (
          <FlatList
            inverted
            data={rows}
            keyExtractor={(r) => r.key}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingVertical: theme.space[4], flexGrow: 1 }}
            onEndReached={loadOlder}
            onEndReachedThreshold={0.3}
            // Inverted: the header sits at the bottom (typing), the footer at the top (history / hint).
            ListHeaderComponent={typing.length > 0 ? <TypingBubble names={typing} /> : null}
            ListFooterComponent={
              loadingOlder ? (
                <ActivityIndicator style={{ paddingVertical: theme.space[4] }} color={theme.color.icon.secondary} />
              ) : messages.length === 0 ? (
                <AppText variant="bodySmall" color="secondary" align="center" style={{ paddingVertical: theme.space[8], paddingHorizontal: theme.space[6] }}>
                  No messages yet. Say hello.
                </AppText>
              ) : !hasMore ? (
                <MenuHint />
              ) : null
            }
            renderItem={({ item: r }) =>
              r.separator ? (
                <AppText variant="caption" color="tertiary" align="center" style={{ paddingTop: theme.space[5], paddingBottom: theme.space[1] }}>
                  {r.separator}
                </AppText>
              ) : (
                <View>
                  <MessageMenu message={r.message!} actions={actionsFor(r.message!)} onAction={(key, emoji) => void onAction(r.message!, key, emoji)}>
                    <View style={{ opacity: r.message!.status === 'sending' ? theme.opacity.pressed : 1 }}>
                      <MessageBubble
                        message={r.message!}
                        reactions={reactions.filter((x) => x.messageId === r.message!.id)}
                        isMine={r.message!.senderId === user.id}
                        continued={!!r.continued}
                        currentUserId={user.id}
                        onToggleReaction={(emoji) => void toggleReaction(r.message!, emoji)}
                        onOpenPhoto={setViewingPhoto}
                      />
                    </View>
                  </MessageMenu>
                  <MessageStatus message={r.message!} receipt={r.receipt} onRetry={() => retry(r.message!)} />
                </View>
              )
            }
          />
        )}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: theme.space[3],
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[3],
            borderTopWidth: theme.borderWidth.thin,
            borderTopColor: theme.color.border.subtle,
            backgroundColor: theme.color.background.primary,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share a photo or meet-up spot"
            onPress={() => setShareOpen(true)}
            style={({ pressed }) => ({
              width: theme.layout.minTouchTarget,
              height: theme.layout.minTouchTarget,
              borderRadius: theme.radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.color.action.secondary.backgroundPressed : theme.color.action.secondary.background,
            })}
          >
            <Ionicons name="add" size={theme.space[7]} color={theme.color.icon.primary} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={(t) => {
              setDraft(t);
              if (t.trim()) notifyTyping(id);
            }}
            placeholder="Message"
            placeholderTextColor={theme.color.text.tertiary}
            accessibilityLabel="Message"
            multiline
            maxLength={2000}
            onSubmitEditing={Platform.OS === 'web' ? onSend : undefined}
            submitBehavior={Platform.OS === 'web' ? 'submit' : 'newline'}
            style={{
              flex: 1,
              color: theme.color.text.primary,
              fontSize: body.fontSize * scale,
              lineHeight: body.lineHeight * scale,
              maxHeight: body.lineHeight * scale * 5 + theme.space[6],
              backgroundColor: theme.color.surface.sunken,
              borderRadius: theme.radius.xl,
              borderWidth: theme.borderWidth.thin,
              borderColor: theme.color.border.default,
              paddingHorizontal: theme.space[5],
              paddingVertical: theme.space[3],
              ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            onPress={onSend}
            disabled={!canSend}
            style={({ pressed }) => ({
              width: theme.layout.minTouchTarget,
              height: theme.layout.minTouchTarget,
              borderRadius: theme.radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.color.action.primary.backgroundPressed : theme.color.action.primary.background,
              opacity: canSend ? 1 : theme.opacity.disabled,
            })}
          >
            <Ionicons name="arrow-up" size={theme.space[7]} color={theme.color.icon.inverse} />
          </Pressable>
        </View>
        {photoError ? (
          <AppText variant="caption" align="center" style={{ paddingBottom: theme.space[2] }}>
            {photoError}
          </AppText>
        ) : null}
        {!realtimeConnected ? (
          <AppText variant="caption" color="tertiary" align="center" style={{ paddingBottom: theme.space[2] }}>
            Live updates unavailable; refreshing every few seconds.
          </AppText>
        ) : null}
      </KeyboardAvoidingView>

      <ReportSheet
        visible={reporting !== null}
        title="Report message"
        quote={reporting?.body}
        onClose={() => setReporting(null)}
        onSubmit={(reason) => report(reporting!, reason)}
      />
      <ReportSheet
        visible={reportingUser}
        title={`Report ${otherUser?.displayName ?? 'user'}`}
        onClose={() => setReportingUser(false)}
        onSubmit={(reason) => reportUser(otherUser!.id, reason)}
      />
      <BlockUserSheet
        name={blocking?.displayName ?? null}
        onClose={() => setBlocking(null)}
        onConfirm={async () => {
          await block(blocking!);
          // A blocked direct chat disappears from the inbox; leave it.
          if (conversation?.type === 'direct') router.back();
        }}
      />
      <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)}>
        <AppText variant="heading">{title}</AppText>
        {conversation ? (
          <>
            <Button
              label={conversation.muted ? 'Unmute notifications' : 'Mute notifications'}
              variant="secondary"
              onPress={() => {
                setOptionsOpen(false);
                void setConversationState(id, { muted: !conversation.muted });
              }}
            />
            <Button
              label={conversation.archivedAt ? 'Move to inbox' : 'Archive'}
              variant="secondary"
              onPress={() => {
                setOptionsOpen(false);
                const archiving = !conversation.archivedAt;
                void setConversationState(id, { archived: archiving });
                if (archiving) router.back();
              }}
            />
          </>
        ) : null}
        {conversation?.groupId ? (
          <Button
            label="View group"
            variant="secondary"
            onPress={() => {
              setOptionsOpen(false);
              router.push({ pathname: '/groups/[id]', params: { id: conversation.groupId! } });
            }}
          />
        ) : null}
        {otherUser ? (
          <>
            <Button
              label={`Report ${otherUser.displayName}`}
              variant="secondary"
              onPress={() => {
                setOptionsOpen(false);
                setReportingUser(true);
              }}
            />
            <Button
              label={`Block ${otherUser.displayName}`}
              variant="destructive"
              onPress={() => {
                setOptionsOpen(false);
                setBlocking(otherUser);
              }}
            />
          </>
        ) : null}
        <Button label="Cancel" variant="ghost" onPress={() => setOptionsOpen(false)} />
      </Sheet>

      <Sheet visible={shareOpen} onClose={() => setShareOpen(false)}>
        <AppText variant="heading">Share</AppText>
        <Button label="Photo library" variant="secondary" onPress={() => void pickPhoto()} />
        <Button
          label="Suggest meet-up spot"
          variant="secondary"
          onPress={() => {
            setShareOpen(false);
            setMeetupOpen(true);
          }}
        />
        <Button label="Cancel" variant="ghost" onPress={() => setShareOpen(false)} />
      </Sheet>

      <MeetupSheet
        visible={meetupOpen}
        onClose={() => setMeetupOpen(false)}
        onSend={(spot) => {
          setMeetupOpen(false);
          sendSpot(id, spot);
        }}
      />

      {/* No animation: see Sheet. */}
      <Modal visible={viewing !== null} transparent animationType="none" onRequestClose={() => setViewingPhoto(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          onPress={() => setViewingPhoto(null)}
          style={{ flex: 1, backgroundColor: theme.color.overlay, alignItems: 'center', justifyContent: 'center', padding: theme.space[5] }}
        >
          {viewing ? <Image source={{ uri: viewing }} style={{ width: '100%', height: '100%' }} contentFit="contain" accessibilityIgnoresInvertColors /> : null}
        </Pressable>
      </Modal>
    </Screen>
  );
}

/** Suggest a meet-up spot: type a place, preview it on the map, send. */
function MeetupSheet({
  visible,
  onClose,
  onSend,
}: {
  visible: boolean;
  onClose: () => void;
  onSend: (spot: { name: string; latitude: number; longitude: number }) => void;
}) {
  const theme = useTheme();
  const [place, setPlace] = useState('');
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const coords = await resolveLocation(place, picked).catch(() => null);
    setBusy(false);
    if (!coords) {
      setError('Could not find that place. Try adding a street, city or ZIP code.');
      return;
    }
    onSend({ name: place.trim(), latitude: coords.latitude, longitude: coords.longitude });
    setPlace('');
    setPicked(null);
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">Suggest a meet-up spot</AppText>
      <AppText variant="bodySmall" color="secondary">
        Pick somewhere public, like a park, gym or store parking lot.
      </AppText>
      <TextField label="Place" placeholder="Zilker Park, Austin" value={place} onChangeText={setPlace} />
      <LocationPicker query={place} name={place.trim()} value={picked} onChange={setPicked} />
      {error ? <AppText variant="caption">{error}</AppText> : null}
      <View style={{ gap: theme.space[2] }}>
        <Button label="Send spot" onPress={() => void submit()} loading={busy} disabled={place.trim().length < 3} />
        <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
      </View>
    </Sheet>
  );
}

/** "Sending…", "Not delivered · Tap to retry", or the read receipt under my latest message. */
function MessageStatus({ message, receipt, onRetry }: { message: Message; receipt?: string; onRetry: () => void }) {
  const theme = useTheme();
  const failed = message.status === 'failed';
  const text = failed ? `${message.error ?? 'Not delivered'} · Tap to retry` : message.status === 'sending' ? 'Sending…' : receipt;
  if (!text) return null;
  return (
    <Pressable disabled={!failed} onPress={onRetry} accessibilityRole={failed ? 'button' : undefined} hitSlop={theme.space[2]}>
      <AppText variant="caption" color={failed ? 'primary' : 'tertiary'} align="right" style={{ marginTop: theme.space[1] }}>
        {text}
      </AppText>
    </Pressable>
  );
}

/** Three dots in an incoming-style bubble while someone types, with who it is underneath. */
function TypingBubble({ names }: { names: string[] }) {
  const theme = useTheme();
  const label = `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} typing`;
  return (
    <View accessibilityLabel={label} accessibilityLiveRegion="polite" style={{ alignSelf: 'flex-start', marginTop: theme.space[3], gap: theme.space[1] }}>
      <View
        style={{
          flexDirection: 'row',
          gap: theme.space[2],
          paddingVertical: theme.space[4],
          paddingHorizontal: theme.space[5],
          borderRadius: theme.radius.lg,
          borderBottomLeftRadius: theme.radius.sm,
          backgroundColor: theme.color.surface.card,
          borderWidth: theme.borderWidth.thin,
          borderColor: theme.color.border.subtle,
        }}
      >
        {[theme.color.text.primary, theme.color.text.secondary, theme.color.text.tertiary].map((color) => (
          <View key={color} style={{ width: theme.space[3], height: theme.space[3], borderRadius: theme.radius.full, backgroundColor: color }} />
        ))}
      </View>
      <AppText variant="caption" color="tertiary">
        {names.length === 1 ? names[0] : `${names.length} people`}
      </AppText>
    </View>
  );
}
