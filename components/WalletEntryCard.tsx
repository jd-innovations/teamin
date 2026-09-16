import React from 'react';
import { View } from 'react-native';

import { formatEventDate } from '@/lib/format';
import type { WalletEntry } from '@/lib/wallet';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface WalletEntryCardProps {
  entry: WalletEntry;
}

/** A single redeemed code: title, discount, code, and expiry. Used on the full Wallet screen and the Me tab's preview. */
export function WalletEntryCard({ entry }: WalletEntryCardProps) {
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
