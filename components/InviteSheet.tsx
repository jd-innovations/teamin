import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Share, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { inviteMessage, inviteUrl } from '@/lib/invite';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { QrCode } from './QrCode';
import { Sheet } from './Sheet';

export interface InviteSheetProps {
  visible: boolean;
  onClose: () => void;
  groupName: string;
  code: string;
  /** Group admins only: replace the code (old links and QR codes stop working). */
  onNewCode?: () => Promise<void>;
  /** Called when the invite went out: Messages opened, shared, or the link or code copied. */
  onShared?: () => void;
  /** Group admins only: open Change code (docs/join-requests-design.md). */
  onChangeCode?: () => void;
  /** The team approves new members, so the sheet says so. */
  approveMembers?: boolean;
}

/**
 * Invite people to a group: a QR code to scan, Messages and share-sheet buttons, and the code
 * itself for typing. Every member can open it (docs/invite-design.md).
 */
export function InviteSheet({ visible, onClose, groupName, code, onNewCode, onShared, onChangeCode, approveMembers = false }: InviteSheetProps) {
  const theme = useTheme();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setConfirmNew(false);
      setError(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const url = inviteUrl(code);
  const message = inviteMessage(groupName, code);

  async function copy(what: 'code' | 'link') {
    await Clipboard.setStringAsync(what === 'code' ? code : url);
    haptics.success();
    setCopied(what);
    onShared?.();
  }

  async function shareViaMessages() {
    // iOS reads the body after "&"; the "?" form also works elsewhere.
    const sms = `sms:${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`;
    try {
      await Linking.openURL(sms);
      onShared?.();
    } catch {
      setError('Messages is not available on this device. Use Share link instead.');
    }
  }

  async function shareLink() {
    const nav = Platform.OS === 'web' ? (globalThis as { navigator?: { share?: (data: object) => Promise<void> } }).navigator : undefined;
    if (Platform.OS === 'web' && !nav?.share) {
      await copy('link');
      return;
    }
    try {
      if (nav?.share) {
        await nav.share({ title: `Join ${groupName} on TeamIn`, text: message });
        onShared?.();
      } else {
        const result = await Share.share({ message });
        if (result.action !== Share.dismissedAction) onShared?.();
      }
    } catch {
      // Dismissed: nothing to do.
    }
  }

  async function newCode() {
    if (!onNewCode) return;
    setBusy(true);
    setError(null);
    try {
      await onNewCode();
      haptics.success();
      setConfirmNew(false);
    } catch {
      haptics.error();
      setError('Could not make a new code. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ alignItems: 'center', gap: theme.space[2] }}>
        <AppText variant="heading" align="center">
          {`Invite to ${groupName}`}
        </AppText>
        <AppText color="secondary" align="center">
          Have them point a camera at this, or send them the link.
        </AppText>
      </View>

      <View style={{ alignItems: 'center', gap: theme.space[3] }}>
        <View
          style={{
            padding: theme.space[3],
            borderRadius: theme.radius.lg,
            borderWidth: theme.borderWidth.thin,
            borderColor: theme.color.border.default,
            backgroundColor: theme.color.qr.background,
          }}
        >
          <QrCode value={url} size={theme.space[11] * 3} accessibilityLabel={`QR code to join ${groupName}`} />
        </View>
        <AppText variant="label" color="secondary">
          SCAN TO JOIN ON TEAMIN
        </AppText>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <View style={{ flex: 1, height: theme.borderWidth.hairline, backgroundColor: theme.color.border.default }} />
        <AppText variant="label" color="secondary">
          OR SHARE A LINK
        </AppText>
        <View style={{ flex: 1, height: theme.borderWidth.hairline, backgroundColor: theme.color.border.default }} />
      </View>

      {Platform.OS !== 'web' ? <Button label="Share via Messages" icon="chatbubble-ellipses" onPress={() => void shareViaMessages()} /> : null}
      <Button
        label={copied === 'link' ? 'Link copied' : 'Share link'}
        icon="link"
        variant={Platform.OS === 'web' ? 'primary' : 'secondary'}
        onPress={() => void shareLink()}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space[3] }}>
        <AppText color="secondary">Code</AppText>
        <AppText variant="heading" accessibilityLabel={`Join code ${code.split('').join(' ')}`}>
          {code}
        </AppText>
        <Button label={copied === 'code' ? 'Copied' : 'Copy'} variant="ghost" size="sm" onPress={() => void copy('code')} />
      </View>

      {onNewCode ? (
        confirmNew ? (
          <View style={{ gap: theme.space[2] }}>
            <AppText variant="bodySmall" color="secondary" align="center">
              Links, QR codes and the code you already shared will stop working. People already in the group stay in.
            </AppText>
            <Button label="Make a new code" variant="destructive" onPress={() => void newCode()} loading={busy} />
            <Button label="Keep this code" variant="ghost" onPress={() => setConfirmNew(false)} disabled={busy} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: theme.space[2] }}>
            {onChangeCode ? (
              <Button
                label="Change code"
                variant="ghost"
                size="sm"
                onPress={() => {
                  onClose();
                  onChangeCode();
                }}
              />
            ) : null}
            <Button label="New random code" variant="ghost" size="sm" onPress={() => setConfirmNew(true)} />
          </View>
        )
      ) : null}
      {onNewCode ? (
        <AppText variant="caption" color="secondary" align="center">
          {approveMembers ? "Anyone with this code can ask to join. New members need an admin's OK." : 'Anyone with this code can join.'}
        </AppText>
      ) : null}

      {error ? (
        <AppText variant="bodySmall" align="center">
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
