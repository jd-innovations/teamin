import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';

import {
  ActionMenu,
  AppText,
  Avatar,
  BlockUserSheet,
  Button,
  LessonSafetyCard,
  LocationPicker,
  MenuHint,
  MessageBubble,
  MessageMenu,
  PhotoViewer,
  ReportSheet,
  Screen,
  Sheet,
  TextField,
  resolveLocation,
  type MessageMenuAction,
  type PickedLocation,
} from '@/components';
import { CAMERA_DENIED_TEXT, canTakePhoto, takePhoto } from '@/lib/camera';
import { haptics } from '@/lib/haptics';
import { formatChatSeparator, formatReadReceipt } from '@/lib/format';
import { sizedImageUrl } from '@/lib/imageSize';
import { lessonPriceText } from '@/lib/lessons';
import { formatPrice, listingImageUrl } from '@/lib/listings';
import { offerErrorText, useConversation, useMessages, type Conversation, type Message, type Offer } from '@/lib/messages';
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
  const {
    conversations,
    send,
    sendPhoto,
    sendSpot,
    retry,
    setConversationState,
    toggleReaction,
    deleteMessage,
    report,
    notifyTyping,
    realtimeConnected,
    offersById,
    makeOffer,
    respondToOffer,
    photoUrl,
  } = useMessages();
  const { messages, reactions, readMarkers, isLoading, hasMore, loadingOlder, loadOlder, typing } = useConversation(id);
  const { block, reportUser } = useSafety();
  const router = useRouter();

  const conversation = conversations.find((c) => c.id === id);
  const [draft, setDraft] = useState('');
  // Where the chat area starts on screen (below the header and listing strip). The keyboard
  // avoider needs it as its offset; measuring beats guessing the header height, which varies by
  // device and text size.
  const chatAreaRef = useRef<View>(null);
  const [chatAreaTop, setChatAreaTop] = useState(0);
  const [reporting, setReporting] = useState<Message | null>(null);
  const [blocking, setBlocking] = useState<BlockedUser | null>(null);
  const [reportingUser, setReportingUser] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [meetupOpen, setMeetupOpen] = useState(false);
  const [viewing, setViewingPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  /** Offer sheet: make a new offer, or counter a pending one. */
  const [offerSheet, setOfferSheet] = useState<{ mode: 'make' } | { mode: 'counter'; offer: Offer } | null>(null);
  const [offerError, setOfferError] = useState<string | null>(null);

  // Direct chats: the other person, for the header and the report / block options.
  const otherUser: BlockedUser | null =
    conversation?.type === 'direct' && conversation.otherUserId
      ? { id: conversation.otherUserId, displayName: conversation.title, avatarUrl: null }
      : null;
  const otherUserId = otherUser?.id;
  const title = conversation?.title ?? 'Conversation';

  // Marketplace chats: the listing, my side of the deal, and the offers so far.
  const listing = conversation?.listing ?? null;
  const role = listing ? (conversation?.buyerId === user.id ? 'buyer' : 'seller') : null;
  const offers = offersById[id] ?? [];
  const offerById = useMemo(() => new Map(offers.map((o) => [o.id, o])), [offers]);
  const pendingOffer = offers.find((o) => o.status === 'pending');
  // Lessons take no offers (the database refuses too).
  const canOffer = role === 'buyer' && listing?.status === 'active' && listing?.kind !== 'lesson' && !pendingOffer;

  async function runOffer(action: () => Promise<void>) {
    setOfferError(null);
    try {
      await action();
    } catch (e) {
      haptics.error();
      setOfferError(offerErrorText(e));
    }
  }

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

  // The photo library or camera opens only after the Share sheet has fully closed (see Sheet onClosed).
  const afterShareClosed = useRef<(() => void) | null>(null);
  function closeShareThen(next: () => void) {
    afterShareClosed.current = next;
    setShareOpen(false);
  }

  async function pickPhoto() {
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

  // Opens instantly with the copy already on screen, then swaps in the sharper zoom-size copy.
  function openPhoto(uri: string, path?: string) {
    setViewingPhoto(uri);
    if (!path) return;
    photoUrl(path, 'zoom')
      .then((sharp) => setViewingPhoto((current) => (current === uri ? sharp : current)))
      .catch(() => undefined);
  }

  async function shootPhoto() {
    setPhotoError(null);
    const photo = await takePhoto();
    if (photo === 'denied') setPhotoError(CAMERA_DENIED_TEXT);
    else if (photo) sendPhoto(id, photo);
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
    if (key === 'react' && emoji) {
      haptics.tap();
      await toggleReaction(message, emoji);
    }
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
              // iPhone: avatar centered above the name (iMessage style). Web headers are left-aligned,
              // so the avatar sits beside the name there.
              style={Platform.OS === 'web' ? { flexDirection: 'row', alignItems: 'center', gap: theme.space[3] } : { alignItems: 'center', gap: theme.space[1] }}
            >
              <Avatar name={title} uri={null} size="sm" />
              <AppText variant={Platform.OS === 'web' ? 'bodyStrong' : 'caption'} numberOfLines={1}>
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
      {listing ? (
        <ListingStrip conversation={conversation!} isSeller={role === 'seller'} onOpen={() => router.push({ pathname: '/listings/[id]', params: { id: listing.id } })} />
      ) : null}
      <View
        ref={chatAreaRef}
        style={{ flex: 1 }}
        onLayout={() => chatAreaRef.current?.measureInWindow((_x, y) => setChatAreaTop(y))}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={chatAreaTop}>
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
              // Inverted: the header sits at the bottom (typing), the footer at the top (history / intro).
              ListHeaderComponent={typing.length > 0 ? <TypingBubble names={typing} /> : null}
              // At the start of the history the intro takes the empty space above a short chat and centers in it,
              // instead of leaving a blank area over the first few messages.
              ListFooterComponentStyle={!loadingOlder && !hasMore ? { flexGrow: 1, justifyContent: 'center' } : undefined}
              ListFooterComponent={
                loadingOlder ? (
                  <ActivityIndicator style={{ paddingVertical: theme.space[4] }} color={theme.color.icon.secondary} />
                ) : !hasMore ? (
                  <View style={{ gap: theme.space[4], paddingVertical: theme.space[6] }}>
                    <ChatIntro conversation={conversation} title={title} empty={messages.length === 0} />
                    {messages.length > 0 ? <MenuHint /> : null}
                  </View>
                ) : null
              }
              renderItem={({ item: r }) =>
                r.separator ? (
                  <AppText variant="caption" color="tertiary" align="center" style={{ paddingTop: theme.space[5], paddingBottom: theme.space[1] }}>
                    {r.separator}
                  </AppText>
                ) : r.message!.kind === 'system' ? (
                  <SystemLine text={systemLineText(r.message!, user.id)} />
                ) : r.message!.kind === 'offer_event' ? (
                  <OfferLine
                    message={r.message!}
                    offer={offerById.get(String((r.message!.meta as { offer_id?: string } | undefined)?.offer_id ?? ''))}
                    me={user.id}
                    onAccept={(o) =>
                    void runOffer(async () => {
                      await respondToOffer(o, 'accept');
                      haptics.success();
                    })
                  }
                    onDecline={(o) => void runOffer(() => respondToOffer(o, 'decline'))}
                    onWithdraw={(o) => void runOffer(() => respondToOffer(o, 'withdraw'))}
                    onCounter={(o) => setOfferSheet({ mode: 'counter', offer: o })}
                  />
                ) : (
                  <View>
                    <MessageMenu
                      message={r.message!}
                      actions={actionsFor(r.message!)}
                      align={r.message!.senderId === user.id ? 'right' : 'left'}
                      myReactions={reactions.filter((x) => x.messageId === r.message!.id && x.userId === user.id).map((x) => x.emoji)}
                      onAction={(key, emoji) => void onAction(r.message!, key, emoji)}
                    >
                      <View style={{ opacity: r.message!.status === 'sending' ? theme.opacity.pressed : 1 }}>
                        <MessageBubble
                          message={r.message!}
                          reactions={reactions.filter((x) => x.messageId === r.message!.id)}
                          isMine={r.message!.senderId === user.id}
                          continued={!!r.continued}
                          currentUserId={user.id}
                          onToggleReaction={(emoji) => {
                          haptics.tap();
                          void toggleReaction(r.message!, emoji);
                        }}
                          onOpenPhoto={openPhoto}
                        />
                      </View>
                    </MessageMenu>
                    <MessageStatus message={r.message!} receipt={r.receipt} onRetry={() => retry(r.message!)} />
                  </View>
                )
              }
            />
          )}

          {listing ? (
            <AppText variant="caption" color="secondary" align="center" style={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[2] }}>
              {listing.status === 'active' ? "Meet somewhere public. Don't pay before you've seen the item." : 'This listing is no longer available.'}
            </AppText>
          ) : null}
          {offerError ? (
            <AppText variant="caption" align="center" style={{ paddingHorizontal: theme.space[5], paddingTop: theme.space[2] }}>
              {offerError}
            </AppText>
          ) : null}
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
      </View>

      <ReportSheet
        visible={reporting !== null}
        title="Report message"
        target="message"
        quote={reporting?.body}
        onClose={() => setReporting(null)}
        onSubmit={(input) => report(reporting!, input)}
      />
      <ReportSheet
        visible={reportingUser}
        title={`Report ${otherUser?.displayName ?? 'user'}`}
        target="user"
        onClose={() => setReportingUser(false)}
        onSubmit={(input) => reportUser(otherUser!.id, input)}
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
      <ActionMenu
        visible={optionsOpen}
        title={title}
        onClose={() => setOptionsOpen(false)}
        options={[
          ...(listing ? [{ label: 'View listing', onPress: () => router.push({ pathname: '/listings/[id]', params: { id: listing.id } }) }] : []),
          ...(otherUser ? [{ label: 'View profile', onPress: () => router.push({ pathname: '/profile/[id]', params: { id: otherUser.id } }) }] : []),
          ...(conversation?.groupId
            ? [{ label: 'View group', onPress: () => router.push({ pathname: '/groups/[id]', params: { id: conversation.groupId! } }) }]
            : []),
          ...(conversation
            ? [
                {
                  label: conversation.muted ? 'Unmute notifications' : 'Mute notifications',
                  onPress: () => void setConversationState(id, { muted: !conversation.muted }),
                },
                {
                  label: conversation.archivedAt ? 'Move to inbox' : 'Archive',
                  onPress: () => {
                    const archiving = !conversation.archivedAt;
                    void setConversationState(id, { archived: archiving });
                    if (archiving) router.back();
                  },
                },
              ]
            : []),
          ...(otherUser
            ? [
                { label: `Report ${otherUser.displayName}`, onPress: () => setReportingUser(true) },
                { label: `Block ${otherUser.displayName}`, destructive: true, onPress: () => setBlocking(otherUser) },
              ]
            : []),
        ]}
      />

      <Sheet
        visible={shareOpen}
        onClose={() => {
          afterShareClosed.current = null;
          setShareOpen(false);
        }}
        onClosed={() => {
          const next = afterShareClosed.current;
          afterShareClosed.current = null;
          next?.();
        }}
      >
        <AppText variant="heading">Share</AppText>
        {canOffer ? (
          <Button
            label="Make an offer"
            onPress={() => {
              setShareOpen(false);
              setOfferSheet({ mode: 'make' });
            }}
          />
        ) : null}
        {canTakePhoto ? <Button label="Take photo" icon="camera-outline" variant="secondary" onPress={() => closeShareThen(() => void shootPhoto())} /> : null}
        <Button label="Photo library" icon="images-outline" variant="secondary" onPress={() => closeShareThen(() => void pickPhoto())} />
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

      <OfferSheet
        visible={offerSheet !== null}
        title={offerSheet?.mode === 'counter' ? 'Counter-offer' : 'Make an offer'}
        initialCents={offerSheet?.mode === 'counter' ? offerSheet.offer.amountCents : (listing?.priceCents ?? 0)}
        askingCents={listing?.priceCents ?? null}
        onClose={() => setOfferSheet(null)}
        onSubmit={async (cents) => {
          const sheet = offerSheet;
          setOfferSheet(null);
          if (!sheet) return;
          await runOffer(() => (sheet.mode === 'counter' ? respondToOffer(sheet.offer, 'counter', cents) : makeOffer(id, cents)));
        }}
      />

      <MeetupSheet
        visible={meetupOpen}
        onClose={() => setMeetupOpen(false)}
        onSend={(spot) => {
          setMeetupOpen(false);
          sendSpot(id, spot);
        }}
      />

      <PhotoViewer visible={viewing !== null} uris={viewing ? [viewing] : []} onClose={() => setViewingPhoto(null)} />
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

/** What the chat is about: photo, title, price and status; tap to open the listing. */
/** Listing status lines are worded per reader: the buyer it sold to sees "You bought this item". */
function systemLineText(message: Message, me: string): string {
  const meta = (message.meta ?? {}) as { status?: string; to_buyer?: boolean };
  if (meta.status === 'sold' && meta.to_buyer && message.senderId !== me) return 'You bought this item';
  return message.body;
}

const STRIP_TAG: Record<NonNullable<Conversation['listing']>['status'], string | null> = {
  active: null,
  pending: 'PENDING',
  sold: 'SOLD',
  expired: 'EXPIRED',
  removed: 'REMOVED',
};

/** Under the strip once a listing is no longer for sale. The chat itself stays open. */
function bannerText(listing: NonNullable<Conversation['listing']>, isSeller: boolean): string | null {
  if (listing.kind === 'lesson' && listing.status === 'pending') {
    return isSeller ? null : "The coach isn't taking new students right now. You can still message.";
  }
  switch (listing.status) {
    case 'pending':
      return isSeller ? null : 'Pending: the seller is holding this for someone. You can still message.';
    case 'sold':
      if (isSeller) return 'You marked this sold. You can keep chatting here.';
      return listing.soldToBuyer ? 'You bought this item. Use this chat to arrange pickup.' : 'This item sold. You can still message the seller.';
    case 'expired':
      return isSeller ? 'This listing expired. Open it to renew.' : 'This listing expired. You can still message the seller.';
    case 'removed':
      return 'This listing is no longer available.';
    default:
      return null;
  }
}

function ListingStrip({ conversation, isSeller, onOpen }: { conversation: Conversation; isSeller: boolean; onOpen: () => void }) {
  const theme = useTheme();
  const listing = conversation.listing!;
  const isLesson = listing.kind === 'lesson';
  const status = isLesson && listing.status === 'pending' ? 'PAUSED' : STRIP_TAG[listing.status];
  const banner = bannerText(listing, isSeller);
  const price = isLesson && listing.priceUnit ? lessonPriceText(listing.priceCents, listing.priceUnit, listing.lessonSessions ?? null) : formatPrice(listing.priceCents);
  return (
    <View>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}, ${price}${status ? `, ${status.toLowerCase()}` : ''}. View listing`}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[5],
        paddingVertical: theme.space[3],
        borderBottomWidth: theme.borderWidth.thin,
        borderBottomColor: theme.color.border.subtle,
        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.background.primary,
      })}
    >
      <View style={{ width: theme.space[10], height: theme.space[10], borderRadius: theme.radius.md, overflow: 'hidden', backgroundColor: theme.color.surface.sunken }}>
        {listing.coverPath ? (
          <Image source={{ uri: sizedImageUrl(listingImageUrl(listing.coverPath), 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {listing.title}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <AppText variant="bodySmall" color="secondary">
            {price}
          </AppText>
          {status ? <Tag text={status} solid={listing.status !== 'pending'} /> : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
    </Pressable>
    {isLesson && !isSeller ? (
      <View style={{ paddingHorizontal: theme.space[5], paddingVertical: theme.space[3], borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.border.subtle }}>
        <LessonSafetyCard compact />
      </View>
    ) : null}
    {banner ? (
      <View
        accessibilityRole="text"
        style={{
          paddingHorizontal: theme.space[5],
          paddingVertical: theme.space[3],
          borderBottomWidth: theme.borderWidth.thin,
          borderBottomColor: theme.color.border.subtle,
          backgroundColor: theme.color.surface.sunken,
        }}
      >
        <AppText variant="bodySmall" color="secondary">
          {banner}
        </AppText>
      </View>
    ) : null}
    </View>
  );
}

function Tag({ text, solid = false }: { text: string; solid?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: theme.space[2],
        paddingVertical: theme.space[1],
        borderRadius: theme.radius.sm,
        backgroundColor: solid ? theme.color.surface.inverse : theme.color.surface.sunken,
      }}
    >
      <AppText variant="caption" color={solid ? 'inverse' : 'primary'}>
        {text}
      </AppText>
    </View>
  );
}

/** A server line ("This listing was marked sold"), centered. */
function SystemLine({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <AppText variant="caption" color="secondary" align="center" style={{ paddingVertical: theme.space[3], paddingHorizontal: theme.space[6] }}>
      {text}
    </AppText>
  );
}

const OFFER_STATUS: Record<Offer['status'], string> = {
  pending: 'Waiting for a reply',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  countered: 'Countered',
  expired: 'Closed',
};

/**
 * An offer line. "made" and "countered" render the offer card with its live status and the
 * actions for whoever must respond (or Withdraw for its creator); "accepted" renders a banner;
 * the rest are plain lines ("Declined the $20 offer").
 */
function OfferLine({
  message,
  offer,
  me,
  onAccept,
  onDecline,
  onWithdraw,
  onCounter,
}: {
  message: Message;
  offer?: Offer;
  me: string;
  onAccept: (o: Offer) => void;
  onDecline: (o: Offer) => void;
  onWithdraw: (o: Offer) => void;
  onCounter: (o: Offer) => void;
}) {
  const theme = useTheme();
  const meta = (message.meta ?? {}) as { action?: string; amount_cents?: number };
  const amount = formatPrice(Number(meta.amount_cents ?? offer?.amountCents ?? 0));
  const mine = message.senderId === me;

  if (meta.action === 'accepted') {
    return (
      <View style={{ marginVertical: theme.space[3], padding: theme.space[4], borderRadius: theme.radius.lg, backgroundColor: theme.color.surface.inverse, gap: theme.space[1] }}>
        <AppText variant="bodyStrong" color="inverse">
          Offer accepted · {amount}
        </AppText>
        <AppText variant="bodySmall" color="inverse">
          Agree on a public place to meet, then pay in person when you have the item.
        </AppText>
      </View>
    );
  }
  if (meta.action !== 'made' && meta.action !== 'countered') {
    return <SystemLine text={mine ? message.body : `${message.senderName.split(' ')[0]}: ${message.body}`} />;
  }

  const pending = offer?.status === 'pending';
  const canRespond = pending && offer && offer.createdBy !== me;
  const canWithdraw = pending && offer && offer.createdBy === me;
  return (
    <View
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        width: theme.space[11] * 4,
        maxWidth: '85%',
        marginVertical: theme.space[3],
        padding: theme.space[4],
        gap: theme.space[3],
        borderRadius: theme.radius.lg,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        backgroundColor: theme.color.surface.card,
      }}
    >
      <View style={{ gap: theme.space[1] }}>
        <AppText variant="caption" color="secondary">
          {meta.action === 'countered' ? 'Counter-offer' : 'Offer'} from {mine ? 'you' : message.senderName.split(' ')[0]}
        </AppText>
        <AppText variant="title">{amount}</AppText>
        <AppText variant="caption" color="tertiary">
          {offer ? OFFER_STATUS[offer.status] : ''}
        </AppText>
      </View>
      {canRespond ? (
        <View style={{ gap: theme.space[2] }}>
          <Button label="Accept" size="sm" onPress={() => onAccept(offer!)} />
          <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
            <Button label="Counter" size="sm" variant="secondary" onPress={() => onCounter(offer!)} style={{ flex: 1 }} />
            <Button label="Decline" size="sm" variant="ghost" onPress={() => onDecline(offer!)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : canWithdraw ? (
        <Button label="Withdraw offer" size="sm" variant="ghost" onPress={() => onWithdraw(offer!)} />
      ) : null}
    </View>
  );
}

/** Amount entry for making or countering an offer. Prices only; payment happens in person. */
function OfferSheet({
  visible,
  title,
  initialCents,
  askingCents,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  initialCents: number;
  askingCents: number | null;
  onClose: () => void;
  onSubmit: (cents: number) => Promise<void>;
}) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState<number | null>(null);

  // Prefill once per opening.
  if (visible && shownFor !== initialCents) {
    setShownFor(initialCents);
    setText(initialCents > 0 ? (initialCents / 100).toString() : '');
  }
  if (!visible && shownFor !== null) setShownFor(null);

  const cents = Math.round(Number(text.replace(/[^0-9.]/g, '')) * 100);
  const valid = Number.isFinite(cents) && cents >= 1 && cents <= 100_000_000;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">{title}</AppText>
      {askingCents !== null ? (
        <AppText variant="bodySmall" color="secondary">
          Asking price {formatPrice(askingCents)}. You pay in person, not in the app.
        </AppText>
      ) : null}
      <TextField label="Amount (USD)" value={text} onChangeText={setText} keyboardType="decimal-pad" placeholder="20" />
      <View style={{ gap: theme.space[2] }}>
        <Button
          label={valid ? `Send ${formatPrice(cents)}` : 'Send offer'}
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await onSubmit(cents);
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
      </View>
    </Sheet>
  );
}

/** Top of a chat's history: who it's with and what it's for, so a short chat doesn't start with a blank screen. */
function ChatIntro({ conversation, title, empty }: { conversation: Conversation | undefined; title: string; empty: boolean }) {
  const theme = useTheme();
  const listing = conversation?.listing ?? null;
  const line = listing
    ? `Messages about ${listing.title}.`
    : conversation?.type === 'group'
      ? `Everyone in ${title} can read and post here.`
      : `Messages between you and ${title}.`;
  return (
    <View style={{ alignItems: 'center', gap: theme.space[2], paddingHorizontal: theme.space[6] }}>
      <Avatar name={title} size="lg" />
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText variant="bodySmall" color="secondary" align="center">
        {empty ? `${line} No messages yet. Say hello.` : line}
      </AppText>
    </View>
  );
}
