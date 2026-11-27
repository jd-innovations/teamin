import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { sizedImageUrl } from '@/lib/imageSize';
import { CONDITION_LABEL, STATUS_LABEL, formatPrice, type Listing } from '@/lib/listings';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface ListingCardProps {
  listing: Listing;
  isFavorited?: boolean;
  onToggleFavorite?: () => void;
}

/**
 * Feed card. The photo is the only colored element; everything else is
 * monochrome. No fixed text heights so Extra Large type can wrap.
 */
export function ListingCard({ listing, isFavorited = false, onToggleFavorite }: ListingCardProps) {
  const theme = useTheme();
  const cover = listing.imageUrls[0];
  // Browse shows active and pending; anything else gets a tag (e.g. on My listings).
  const tag = listing.status === 'active' ? null : STATUS_LABEL[listing.status].toUpperCase();

  return (
    <Link href={{ pathname: '/listings/[id]', params: { id: listing.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}, ${formatPrice(listing.priceCents)}, ${listing.categoryName}${tag ? `, ${tag.toLowerCase()}` : ''}`}
      >
        {({ pressed }) => (
          <Card padded={false} style={{ opacity: pressed ? theme.opacity.pressed : 1 }}>
            <View style={{ aspectRatio: 4 / 3, backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center' }}>
              {cover ? (
                <Image source={{ uri: sizedImageUrl(cover, 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
              ) : (
                <Ionicons name="image-outline" size={theme.space[9]} color={theme.color.icon.disabled} />
              )}
              {tag ? (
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
                    {tag}
                  </AppText>
                </View>
              ) : (
                <View
                  style={{
                    position: 'absolute',
                    bottom: theme.space[3],
                    left: theme.space[3],
                    paddingHorizontal: theme.space[3],
                    paddingVertical: theme.space[1],
                    borderRadius: theme.radius.full,
                    backgroundColor: theme.color.surface.inverse,
                  }}
                >
                  <AppText variant="caption" color="inverse">
                    {CONDITION_LABEL[listing.condition].toUpperCase()}
                  </AppText>
                </View>
              )}
              {onToggleFavorite ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isFavorited ? 'Remove from saved' : 'Save listing'}
                  accessibilityState={{ selected: isFavorited }}
                  onPress={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleFavorite();
                  }}
                  hitSlop={theme.space[2]}
                  style={{
                    position: 'absolute',
                    top: theme.space[3],
                    right: theme.space[3],
                    width: theme.space[8],
                    height: theme.space[8],
                    borderRadius: theme.radius.full,
                    backgroundColor: theme.color.surface.inverse,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={isFavorited ? 'heart' : 'heart-outline'} size={theme.space[5]} color={theme.color.icon.inverse} />
                </Pressable>
              ) : null}
            </View>
            <View style={{ padding: theme.space[4], gap: theme.space[1] }}>
              <AppText variant="bodyStrong">{formatPrice(listing.priceCents)}</AppText>
              <AppText numberOfLines={2}>{listing.title}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
                <Ionicons name="location-outline" size={theme.space[4]} color={theme.color.icon.secondary} />
                <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
                  {listing.locationText || listing.categoryName}
                </AppText>
              </View>
            </View>
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
