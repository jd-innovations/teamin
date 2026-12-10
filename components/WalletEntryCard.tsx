import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { formatEventDate } from '@/lib/format';
import { checkoutCodeFor, SHOP_ORIGIN, shopLink } from '@/lib/promoShop';
import type { WalletEntry } from '@/lib/wallet';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

export interface WalletEntryCardProps {
  entry: WalletEntry;
}

/**
 * A single redeemed code: title, discount, description and expiry. A partner code with a shop link
 * (docs/wallet-shop-design.md) also shows the code to type at checkout with Copy, a "Shop at <partner>" button that
 * opens jointeamin.com/go/<id> in the browser, and the commission disclosure. Expired codes drop both.
 */
export function WalletEntryCard({ entry }: WalletEntryCardProps) {
  const theme = useTheme();
  const expired = entry.expiresAt !== null && new Date(entry.expiresAt).getTime() < Date.now();
  const shop = !expired && entry.shopId ? entry.shopId : null;
  const checkout = checkoutCodeFor(entry);
  const partner = entry.partnerName || 'the partner';
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <Card style={{ gap: theme.space[3], opacity: expired ? theme.opacity.disabled : 1 }}>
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
      {shop ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
              padding: theme.space[3],
              borderRadius: theme.radius.md,
              backgroundColor: theme.color.surface.sunken,
              borderWidth: theme.borderWidth.thin,
              borderStyle: 'dashed',
              borderColor: theme.color.border.default,
            }}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="caption" color="secondary">
                Code at checkout
              </AppText>
              <AppText variant="bodyStrong" selectable>
                {checkout}
              </AppText>
            </View>
            <Button
              label={copied ? 'Copied' : 'Copy'}
              icon={copied ? 'checkmark' : 'copy-outline'}
              variant="secondary"
              size="sm"
              accessibilityLabel={`Copy checkout code ${checkout}`}
              onPress={async () => {
                await Clipboard.setStringAsync(checkout);
                setCopied(true);
              }}
            />
          </View>
          <Button label={`Shop at ${partner}`} icon="open-outline" onPress={() => void Linking.openURL(shopLink(SHOP_ORIGIN, shop))} />
          <AppText variant="caption" color="secondary">
            {`Opens ${partner} in your browser. TeamIn may earn a commission when you buy.`}
          </AppText>
        </>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[3] }}>
        <AppText variant="caption" color="tertiary">
          {`${shop ? 'Redeemed' : 'Code'} ${entry.code} · ${shop ? '' : 'redeemed '}${formatEventDate(entry.redeemedAt)}`}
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
