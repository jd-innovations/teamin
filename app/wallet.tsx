import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen, TextField } from '@/components';
import { formatEventDate } from '@/lib/format';
import { normalizePromoCode, useWallet, type RedeemFailure, type WalletEntry } from '@/lib/wallet';
import { useTheme } from '@/theme';

const FAILURE_COPY: Record<RedeemFailure, string> = {
  not_found: 'That code is not valid. Check it and try again.',
  not_started: 'That code is not active yet.',
  expired: 'That code has expired.',
  already_redeemed: 'You already redeemed that code.',
  exhausted: 'That code has been fully claimed.',
};

export default function WalletScreen() {
  const theme = useTheme();
  const { entries, isLoading, error, refresh, redeem } = useWallet();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const canSubmit = normalizePromoCode(code).length >= 4 && !busy;

  async function onRedeem() {
    if (!canSubmit) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await redeem(code);
      if (result.ok) {
        setFeedback({ kind: 'ok', text: `${result.entry.title} added to your wallet.` });
        setCode('');
      } else {
        setFeedback({ kind: 'error', text: FAILURE_COPY[result.reason] });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Could not redeem right now. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <SectionTitle>Redeem a code</SectionTitle>
      <Card style={{ gap: theme.space[4], marginBottom: theme.space[7] }}>
        <TextField
          label="Promo code"
          placeholder="WELCOME10"
          value={code}
          onChangeText={(t) => {
            setCode(t.toUpperCase());
            if (feedback) setFeedback(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={24}
          returnKeyType="go"
          onSubmitEditing={() => void onRedeem()}
          hint="Codes come from Team Joined partners and your organizers."
        />
        {feedback ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <Ionicons name={feedback.kind === 'ok' ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={theme.space[6]} color={theme.color.icon.primary} />
            <AppText variant="bodySmall" style={{ flex: 1 }}>
              {feedback.text}
            </AppText>
          </View>
        ) : null}
        <Button label="Redeem" onPress={() => void onRedeem()} loading={busy} disabled={!canSubmit} />
      </Card>

      <SectionTitle>Your codes</SectionTitle>
      {isLoading ? (
        <View style={{ paddingVertical: theme.space[8], alignItems: 'center' }}>
          <ActivityIndicator color={theme.color.icon.secondary} />
        </View>
      ) : error ? (
        <Card style={{ alignItems: 'center', gap: theme.space[4] }}>
          <AppText color="secondary" align="center">
            {error}
          </AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} />
        </Card>
      ) : entries.length === 0 ? (
        <Card>
          <AppText color="secondary">Nothing redeemed yet. Codes you redeem show up here with their details.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {entries.map((entry) => (
            <WalletEntryCard key={entry.redemptionId} entry={entry} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function WalletEntryCard({ entry }: { entry: WalletEntry }) {
  const theme = useTheme();
  const expired = entry.expiresAt !== null && new Date(entry.expiresAt).getTime() < Date.now();

  return (
    <Card style={{ gap: theme.space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[4] }}>
        <View style={{ flex: 1 }}>
          <AppText variant="subheading">{entry.title}</AppText>
          {entry.partnerName ? (
            <AppText variant="bodySmall" color="secondary">
              {entry.partnerName}
            </AppText>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: theme.space[3], paddingVertical: theme.space[1], borderRadius: theme.radius.full, backgroundColor: theme.color.surface.inverse }}>
          <AppText variant="label" color="inverse">
            {entry.discountText}
          </AppText>
        </View>
      </View>
      {entry.description ? <AppText variant="bodySmall">{entry.description}</AppText> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: theme.space[1] }}>
        <AppText variant="caption" color="tertiary">
          Code {entry.code} · redeemed {formatEventDate(entry.redeemedAt)}
        </AppText>
        {entry.expiresAt ? (
          <AppText variant="caption" color="tertiary">
            {expired ? 'Expired' : `Expires ${formatEventDate(entry.expiresAt)}`}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
