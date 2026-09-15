import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Button, MessageBubble, MessageMenu, Screen, TextField, type MessageMenuAction } from '@/components';
import { useConversation, useMessages, type Message } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { useFontScale, useTheme } from '@/theme';

export default function ConversationScreen() {
  const theme = useTheme();
  const { scale } = useFontScale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { conversations, send, toggleReaction, deleteMessage, report, notifyTyping, realtimeConnected } = useMessages();
  const { messages, reactions, isLoading, typing } = useConversation(id);

  const conversation = conversations.find((c) => c.id === id);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState<Message | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (messages.length > 0) setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function onSend() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await send(id, body);
      setDraft('');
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
    else base.push({ key: 'report', label: 'Report', destructive: true });
    return base;
  }

  async function onAction(message: Message, key: MessageMenuAction['key'], emoji?: string) {
    if (key === 'react' && emoji) await toggleReaction(message, emoji);
    if (key === 'copy') await Clipboard.setStringAsync(message.body);
    if (key === 'delete') await deleteMessage(message);
    if (key === 'report') setReporting(message);
  }

  const body = theme.typography.body;

  return (
    <Screen scroll={false} padded={false} edges={['top', 'bottom']}>
      <Stack.Screen options={{ title: conversation?.title ?? 'Conversation' }} />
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
        {!realtimeConnected ? (
          <AppText variant="caption" color="tertiary" align="center" style={{ paddingBottom: theme.space[2] }}>
            Live updates unavailable; refreshing periodically.
          </AppText>
        ) : null}
      </KeyboardAvoidingView>

      <ReportSheet message={reporting} onClose={() => setReporting(null)} onSubmit={report} />
    </Screen>
  );
}

function ReportSheet({ message, onClose, onSubmit }: { message: Message | null; onClose: () => void; onSubmit: (m: Message, reason: string) => Promise<void> }) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (message) {
      setReason('');
      setDone(false);
    }
  }, [message]);

  async function submit() {
    if (!message || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await onSubmit(message, reason.trim());
      setDone(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={message !== null} transparent animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: theme.color.overlay, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: theme.color.surface.elevated,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            padding: theme.space[6],
            gap: theme.space[4],
            width: '100%',
            maxWidth: theme.layout.contentMaxWidth,
            alignSelf: 'center',
          }}
        >
          <AppText variant="heading">Report message</AppText>
          {done ? (
            <>
              <AppText color="secondary">Thanks. A moderator will review it.</AppText>
              <Button label="Done" onPress={onClose} />
            </>
          ) : (
            <>
              <AppText variant="bodySmall" color="secondary" numberOfLines={3}>
                “{message?.body}”
              </AppText>
              <TextField label="What is wrong with it?" placeholder="Harassment, spam, off-topic..." value={reason} onChangeText={setReason} multiline autoFocus />
              <Button label="Send report" onPress={() => void submit()} loading={busy} disabled={reason.trim().length < 3} />
              <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
