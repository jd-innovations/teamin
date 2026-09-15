import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { CONDITION_LABEL, formatPrice, type Listing } from '@/lib/listings';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface ListingCardProps {
  listing: Listing;
}

/**
 * Feed card. The photo is the only colored element; everything else is
 * monochrome. No fixed text heights so Extra Large type can wrap.
 */
export function ListingCard({ listing }: ListingCardProps) {
  const theme = useTheme();
  const cover = listing.imageUrls[0];
  const sold = listing.status === 'sold';

  return (
    <Link href={{ pathname: '/listings/[id]', params: { id: listing.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={`${listing.title}, ${formatPrice(listing.priceCents)}, ${listing.categoryName}${sold ? ', sold' : ''}`}>
        {({ pressed }) => (
          <Card padded={false} style={{ opacity: pressed ? theme.opacity.pressed : 1 }}>
            <View style={{ aspectRatio: 4 / 3, backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center' }}>
              {cover ? (
                <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
              ) : (
                <Ionicons name="image-outline" size={theme.space[9]} color={theme.color.icon.disabled} />
              )}
              {sold ? (
                <View
                  style={{
                    position: 'absolute',
                    top: theme.space[3],
                    left: theme.space[3],
                    paddingHorizontal: theme.space[3],
                    paddingVertical: theme.space[1],
                    borderRadius: theme.radius.full,
                    backgroundColor: theme.color.surface.inverse,
                  }}
                >
                  <AppText variant="caption" color="inverse">
                    SOLD
                  </AppText>
                </View>
              ) : null}
            </View>
            <View style={{ padding: theme.space[4], gap: theme.space[1] }}>
              <AppText variant="bodyStrong">{formatPrice(listing.priceCents)}</AppText>
              <AppText>{listing.title}</AppText>
              <AppText variant="bodySmall" color="secondary">
                {CONDITION_LABEL[listing.condition]} · {listing.categoryName}
                {listing.locationText ? ` · ${listing.locationText}` : ''}
              </AppText>
            </View>
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
