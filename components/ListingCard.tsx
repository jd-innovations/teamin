import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { sizedImageUrl } from '@/lib/imageSize';
import { LESSON_FORMAT_LABEL, LESSON_MODE_LABEL, lessonPriceText, lessonSummary } from '@/lib/lessons';
import { CONDITION_LABEL, categoryLabel, formatPrice, listingPriceText, statusLabel, type Listing } from '@/lib/listings';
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
  const tag = listing.status === 'active' ? null : statusLabel(listing).toUpperCase();
  const lesson = listing.lesson;
  const price = listingPriceText(listing);
  const badge = lesson ? LESSON_FORMAT_LABEL[lesson.format] : listing.condition ? CONDITION_LABEL[listing.condition] : null;
  const place = lesson && lesson.mode === 'online' ? LESSON_MODE_LABEL.online : listing.locationText || categoryLabel(listing.categoryName, listing.kind);

  return (
    <Link href={{ pathname: '/listings/[id]', params: { id: listing.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${lesson ? 'Lesson: ' : ''}${listing.title}, ${price}, ${categoryLabel(listing.categoryName, listing.kind)}${tag ? `, ${tag.toLowerCase()}` : ''}`}
      >
        {({ pressed }) => (
          <Card padded={false} style={{ opacity: pressed ? theme.opacity.pressed : 1 }}>
            <View style={{ aspectRatio: 4 / 3, backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center' }}>
              {cover ? (
                <Image source={{ uri: sizedImageUrl(cover, 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
              ) : (
                <Ionicons name={lesson ? 'school-outline' : 'image-outline'} size={theme.space[9]} color={theme.color.icon.disabled} />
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
              ) : badge ? (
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
                    {badge.toUpperCase()}
                  </AppText>
                </View>
              ) : null}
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
              <AppText variant="bodyStrong">{price}</AppText>
              <AppText numberOfLines={2}>{listing.title}</AppText>
              {lesson ? (
                <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
                  {lessonSummary(lesson)}
                </AppText>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
                <Ionicons name={lesson?.mode === 'online' ? 'videocam-outline' : 'location-outline'} size={theme.space[4]} color={theme.color.icon.secondary} />
                <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
                  {place}
                </AppText>
              </View>
            </View>
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
