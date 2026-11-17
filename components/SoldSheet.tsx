import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { ListingBuyer } from '@/lib/listings';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Sheet } from './Sheet';

export interface SoldSheetProps {
  visible: boolean;
  onClose: () => void;
  /** People who messaged about the listing. */
  loadBuyers: () => Promise<ListingBuyer[]>;
  /** null means "someone else" or not saying. */
  onConfirm: (buyerId: string | null) => Promise<void>;
}

/** "Who bought it?" Optional: their chat says "You bought this item", the others "This item sold". */
export function SoldSheet({ visible, onClose, loadBuyers, onConfirm }: SoldSheetProps) {
  const theme = useTheme();
  const [buyers, setBuyers] = useState<ListingBuyer[] | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setBuyers(null);
    setChoice(null);
    setFailed(null);
    loadBuyers()
      .then((b) => active && setBuyers(b))
      .catch(() => active && setBuyers([]));
    return () => {
      active = false;
    };
  }, [visible, loadBuyers]);

  async function confirm() {
    setBusy(true);
    setFailed(null);
    try {
      await onConfirm(choice);
      onClose();
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : 'Could not mark it sold. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const options: { id: string | null; name: string; avatarUrl: string | null }[] = [
    ...(buyers ?? []).map((b) => ({ id: b.id, name: b.displayName, avatarUrl: b.avatarUrl })),
    { id: null, name: 'Someone else, or skip', avatarUrl: null },
  ];

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">Who bought it?</AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginTop: theme.space[1], marginBottom: theme.space[4] }}>
        Optional. Everyone who messaged you about it gets a note that it sold, and the listing leaves the marketplace.
      </AppText>
      {buyers === null ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : (
        <View accessibilityRole="radiogroup" style={{ gap: theme.space[2] }}>
          {options.map((o) => {
            const selected = choice === o.id;
            return (
              <Pressable
                key={o.id ?? 'none'}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setChoice(o.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[3],
                  padding: theme.space[3],
                  borderRadius: theme.radius.md,
                  borderWidth: theme.borderWidth.thin,
                  borderColor: selected ? theme.color.surface.inverse : theme.color.border.subtle,
                  minHeight: theme.layout.minTouchTarget,
                }}
              >
                {o.id ? <Avatar name={o.name} uri={o.avatarUrl} size="sm" /> : <Ionicons name="person-outline" size={theme.space[6]} color={theme.color.icon.secondary} />}
                <AppText style={{ flex: 1 }}>{o.name}</AppText>
                <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={theme.space[6]} color={theme.color.icon.primary} />
              </Pressable>
            );
          })}
        </View>
      )}
      {failed ? (
        <AppText variant="bodySmall" style={{ marginTop: theme.space[3] }}>
          {failed}
        </AppText>
      ) : null}
      <Button label="Mark as sold" onPress={() => void confirm()} loading={busy} disabled={buyers === null} style={{ marginTop: theme.space[5] }} />
    </Sheet>
  );
}
