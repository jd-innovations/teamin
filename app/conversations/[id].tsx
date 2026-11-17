import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText, BlockUserSheet, Button, MenuHint, MessageBubble, MessageMenu, ReportSheet, Screen, Sheet, type MessageMenuAction } from '@/components';
import { useConversation, useMessages, type Message } from '@/lib/messages';
import { useSafety, type BlockedUser } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { useFontScale, useTheme } from '@/theme';

export default function ConversationScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { conversations, send, toggleReaction, deleteMessage, report, notifyTyping, realtimeConnected } = useMessages();
  const { messages, reactions, isLoading, typing } = useConversation(id);
  const { block, reportUser } = useSafety();
  const router = useRouter();

  const conversation = conversations.find((c) => c.id === id);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState<Message | null>(null);
  const [blocking, setBlocking] = useState<BlockedUser | null>(null);
  const [reportingUser, setReportingUser] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (messages.length > 0) setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function onSend() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await send(id, body);
      setDraft('');
    } catch (e) {
      const blocked = (e as { message?: string }).message?.includes('user_blocked');
      setSendError(blocked ? "You can't message this person." : 'Message not sent. Try again.');
    } finally {
      setSending(false);
    }
  }

  function actionsFor(message: Message): MessageMenuAction[] {
    const base: MessageMenuAction[] = [
      { key: 'react', label: 'React' },
      { key: 'copy', label: 'Copy' },
    ];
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

  // Direct chats: the other person, for the header's report / block options.
  const otherUser: BlockedUser | null =
    conversation?.type === 'direct' && conversation.otherUserId
      ? { id: conversation.otherUserId, displayName: conversation.title, avatarUrl: null }
      : null;

  const body = theme.typography.body;

  return (
    <Screen scroll={false} padded={false} edges={['top', 'bottom']}>
      <Stack.Screen
        options={{
          title: conversation?.title ?? 'Conversation',
          headerRight: otherUser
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
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[4], flexGrow: 1, justifyContent: 'flex-end' }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            renderItem={({ item, index }) => {
              const prev = messages[index - 1];
              const continued = Boolean(prev && prev.senderId === item.senderId && new Date(item.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000);
              return (
                <MessageMenu message={item} actions={actionsFor(item)} onAction={(key, emoji) => void onAction(item, key, emoji)}>
                  <MessageBubble
                    message={item}
                    reactions={reactions.filter((r) => r.messageId === item.id)}
                    isMine={item.senderId === user.id}
                    continued={continued}
                    currentUserId={user.id}
                    onToggleReaction={(emoji) => void toggleReaction(item, emoji)}
                  />
                </MessageMenu>
              );
            }}
            ListHeaderComponent={messages.length > 0 ? <MenuHint /> : null}
            ListEmptyComponent={
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.space[8] }}>
                <AppText color="secondary" align="center">
                  No messages yet. Say hello.
                </AppText>
              </View>
            }
          />
        )}

        {typing.length > 0 ? (
          <AppText variant="caption" color="tertiary" style={{ paddingHorizontal: theme.space[5], paddingBottom: theme.space[2] }}>
            {typing.join(', ')} {typing.length === 1 ? 'is' : 'are'} typing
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
            onSubmitEditing={Platform.OS === 'web' ? () => void onSend() : undefined}
            blurOnSubmit={Platform.OS === 'web'}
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
            onPress={() => void onSend()}
            disabled={!draft.trim() || sending}
            style={({ pressed }) => ({
              width: theme.layout.minTouchTarget,
              height: theme.layout.minTouchTarget,
              borderRadius: theme.radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.color.action.primary.backgroundPressed : theme.color.action.primary.background,
              opacity: !draft.trim() || sending ? theme.opacity.disabled : 1,
            })}
          >
            <Ionicons name="arrow-up" size={theme.space[7]} color={theme.color.icon.inverse} />
          </Pressable>
        </View>
        {sendError ? (
          <AppText variant="caption" align="center" style={{ paddingBottom: theme.space[2] }}>
            {sendError}
          </AppText>
        ) : null}
        {!realtimeConnected ? (
          <AppText variant="caption" color="tertiary" align="center" style={{ paddingBottom: theme.space[2] }}>
            Live updates unavailable; refreshing periodically.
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
        <AppText variant="heading">{otherUser?.displayName}</AppText>
        <Button
          label="Report"
          variant="secondary"
          onPress={() => {
            setOptionsOpen(false);
            setReportingUser(true);
          }}
        />
        <Button
          label="Block"
          variant="destructive"
          onPress={() => {
            setOptionsOpen(false);
            setBlocking(otherUser);
          }}
        />
        <Button label="Cancel" variant="ghost" onPress={() => setOptionsOpen(false)} />
      </Sheet>
    </Screen>
  );
}
