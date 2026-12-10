import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { haptics } from '@/lib/haptics';
import { AppText, Avatar, BlockUserSheet, Button, Card, LessonSafetyCard, Location, PhotoViewer, ReportSheet, Screen, SoldSheet } from '@/components';
import { sizedImageUrl } from '@/lib/imageSize';
import { LESSON_MODE_LABEL, LESSON_PAYMENT_NOTE, lessonLevelsText, lessonSummary } from '@/lib/lessons';
import {
  CONDITION_LABEL,
  MAX_RENEWALS,
  canRenew,
  categoryLabel,
  daysLeft,
  listingErrorText,
  listingPriceText,
  statusLabel,
  useListings,
  type Listing,
  type ListingAction,
} from '@/lib/listings';
import { useMessages } from '@/lib/messages';
import { useSafety } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function ListingDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { peek, getListing, changeStatus, loadBuyers, favoriteIds, toggleFavorite } = useListings();
  const { openListingChat } = useMessages();
  const { user } = useSession();
  const { block, reportListing } = useSafety();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const [listing, setListing] = useState<Listing | null | undefined>(peek(id));
  const [busy, setBusy] = useState<'contact' | ListingAction | null>(null);
  const [selling, setSelling] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Re-read on focus so changes made on the edit screen show when you come back.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getListing(id).then((fresh) => {
        if (!cancelled) setListing(fresh);
      });
      return () => {
        cancelled = true;
      };
    }, [id, getListing]),
  );

  if (listing === undefined) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Listing' }} />
        <ActivityIndicator color={theme.color.icon.secondary} />
      </Screen>
    );
  }

  if (listing === null) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Listing' }} />
        <Card>
          <AppText variant="heading">Listing not found</AppText>
          <AppText color="secondary" style={{ marginTop: theme.space[2] }}>
            It may have been sold or removed.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const isSeller = listing.sellerId === user.id;
  const lesson = listing.lesson;
  const imageWidth = Math.min(width, theme.layout.contentMaxWidth) - theme.space[5] * 2;

  async function contactSeller() {
    setBusy('contact');
    try {
      const conversationId = await openListingChat(listing!.id);
      router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen background="secondary">
      <Stack.Screen
        options={{
          title: listing.title,
          headerRight: isSeller
            ? undefined
            : () => {
                const saved = favoriteIds.has(listing.id);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={saved ? 'Remove from saved' : 'Save listing'}
                    accessibilityState={{ selected: saved }}
                    hitSlop={theme.space[3]}
                    onPress={() => void toggleFavorite(listing.id)}
                    style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name={saved ? 'heart' : 'heart-outline'} size={theme.space[7]} color={theme.color.icon.primary} />
                  </Pressable>
                );
              },
        }}
      />

      {listing.imageUrls.length > 0 ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginBottom: theme.space[5] }}>
          {listing.imageUrls.map((uri, i) => (
            <Pressable
              key={uri}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Photo ${i + 1} of ${listing.imageUrls.length}`}
              accessibilityHint="Opens the photo full screen"
              onPress={() => setViewerIndex(i)}
              style={{ marginRight: theme.space[3] }}
            >
              <Image
                source={{ uri: sizedImageUrl(uri, 'large') }}
                // The browse card already cached the 'thumb' copy: show it at once, then sharpen.
                placeholder={{ uri: sizedImageUrl(uri, 'thumb') }}
                placeholderContentFit="cover"
                style={{ width: imageWidth, aspectRatio: 4 / 3, borderRadius: theme.radius.lg, backgroundColor: theme.color.surface.sunken }}
                contentFit="cover"
                transition={150}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={{ aspectRatio: 4 / 3, borderRadius: theme.radius.lg, backgroundColor: theme.color.surface.sunken, alignItems: 'center', justifyContent: 'center', marginBottom: theme.space[5] }}>
          <Ionicons name={listing.kind === 'lesson' ? 'school-outline' : 'image-outline'} size={theme.space[10]} color={theme.color.icon.disabled} />
        </View>
      )}

      <AppText variant="title">{listingPriceText(listing)}</AppText>
      <AppText variant="heading" style={{ marginBottom: theme.space[2] }}>
        {listing.title}
      </AppText>
      <AppText variant="bodySmall" color="secondary" style={{ marginBottom: theme.space[5] }}>
        {[
          lesson ? `${categoryLabel(listing.categoryName, 'lesson')} lessons` : null,
          lesson ? lessonSummary(lesson) : null,
          !lesson && listing.condition ? CONDITION_LABEL[listing.condition] : null,
          !lesson ? listing.categoryName : null,
          !lesson && listing.locationText ? listing.locationText : null,
          listing.status !== 'active' ? statusLabel(listing) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>

      {lesson ? (
        <Card style={{ marginBottom: theme.space[5], gap: theme.space[3] }}>
          <LessonFact icon="stats-chart-outline" label="Levels" value={lessonLevelsText(lesson.levels)} />
          <LessonFact
            icon={lesson.mode === 'online' ? 'videocam-outline' : 'location-outline'}
            label="Where"
            value={lesson.mode === 'online' || !listing.locationText ? LESSON_MODE_LABEL[lesson.mode] : `${LESSON_MODE_LABEL[lesson.mode]} · ${listing.locationText}`}
          />
          {lesson.availability ? <LessonFact icon="calendar-outline" label="Availability" value={lesson.availability} /> : null}
        </Card>
      ) : null}

      {listing.description ? (
        <Card style={{ marginBottom: theme.space[5] }}>
          <AppText>{listing.description}</AppText>
        </Card>
      ) : null}

      {listing.latitude !== null && listing.longitude !== null ? (
        <View style={{ marginBottom: theme.space[5] }}>
          <Location
            name={listing.locationText || (lesson ? 'Lesson area' : 'Pickup area')}
            address={lesson ? 'Approximate lesson area' : 'Approximate pickup area'}
            latitude={listing.latitude}
            longitude={listing.longitude}
            approximate
          />
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listing.sellerName}, ${isSeller ? 'your listing' : lesson ? 'coach' : 'seller'}. View profile`}
        onPress={() => router.push({ pathname: '/profile/[id]', params: { id: listing.sellerId } })}
        style={({ pressed }) => ({ opacity: pressed ? theme.opacity.pressed : 1, marginBottom: theme.space[5] })}
      >
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
          <Avatar name={listing.sellerName} uri={listing.sellerAvatarUrl} size="md" />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{listing.sellerName}</AppText>
            <AppText variant="bodySmall" color="secondary">
              {isSeller ? 'Your listing' : lesson ? 'Coach · View profile' : 'Seller'}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />
        </Card>
      </Pressable>

      {isSeller ? (
        <SellerControls
          listing={listing}
          busy={busy}
          error={actionError}
          onAction={async (action) => {
            setBusy(action);
            setActionError(null);
            try {
              const fresh = await changeStatus(listing.id, action);
              haptics.success();
              if (action === 'remove') router.back();
              else if (fresh) setListing(fresh);
            } catch (e) {
              haptics.error();
              setActionError(listingErrorText(e));
            } finally {
              setBusy(null);
            }
          }}
          onSell={() => setSelling(true)}
          onEdit={() => router.push({ pathname: '/listings/edit/[id]', params: { id: listing.id } })}
        />
      ) : (
        <>
          {listing.status === 'pending' ? (
            <Card variant="sunken" style={{ marginBottom: theme.space[4] }}>
              <AppText variant="bodySmall" color="secondary">
                {lesson
                  ? "The coach isn't taking new students right now. You can still message to ask about openings."
                  : 'Pending: the seller is holding this for someone. You can still message in case it falls through.'}
              </AppText>
            </Card>
          ) : null}
          {lesson ? <LessonSafetyCard /> : null}
          <Button
            label={lesson ? 'Message coach' : 'Message seller'}
            onPress={() => void contactSeller()}
            loading={busy === 'contact'}
            disabled={listing.status !== 'active' && listing.status !== 'pending'}
          />
          <AppText variant="caption" color="tertiary" align="center" style={{ marginTop: theme.space[3] }}>
            {lesson ? LESSON_PAYMENT_NOTE : 'TeamIn does not handle payment. Arrange pickup and payment with the seller directly.'}
          </AppText>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.space[2], marginTop: theme.space[5] }}>
            <Button label="Report listing" variant="ghost" size="sm" onPress={() => setReporting(true)} />
            <Button label={lesson ? 'Block coach' : 'Block seller'} variant="ghost" size="sm" onPress={() => setBlocking(true)} />
          </View>
          <ReportSheet
            visible={reporting}
            title={lesson ? 'Report lesson listing' : 'Report listing'}
            target="listing"
            quote={listing.title}
            onClose={() => setReporting(false)}
            onSubmit={(input) => reportListing(listing.id, input)}
          />
          <BlockUserSheet
            name={blocking ? listing.sellerName : null}
            onClose={() => setBlocking(false)}
            onConfirm={async () => {
              await block({ id: listing.sellerId, displayName: listing.sellerName, avatarUrl: listing.sellerAvatarUrl });
              router.back();
            }}
          />
        </>
      )}

      {isSeller ? (
        <SoldSheet
          visible={selling}
          onClose={() => setSelling(false)}
          loadBuyers={() => loadBuyers(listing.id)}
          onConfirm={async (buyerId) => {
            try {
              const fresh = await changeStatus(listing.id, 'sold', buyerId);
              haptics.success();
              if (fresh) setListing(fresh);
            } catch (e) {
              throw new Error(listingErrorText(e));
            }
          }}
        />
      ) : null}

      <PhotoViewer
        visible={viewerIndex !== null}
        uris={listing.imageUrls.map((uri) => sizedImageUrl(uri, 'zoom'))}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
      />
    </Screen>
  );
}

/** What the seller can do in each status, plus where the listing stands. */
function SellerControls({
  listing,
  busy,
  error,
  onAction,
  onSell,
  onEdit,
}: {
  listing: Listing;
  busy: string | null;
  error: string | null;
  onAction: (action: ListingAction) => void;
  onSell: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const left = daysLeft(listing);
  const renewable = canRenew(listing);
  const live = listing.status === 'active' || listing.status === 'pending';
  const isLesson = listing.kind === 'lesson';

  const note =
    isLesson && listing.status === 'pending'
      ? `Paused. Still visible, marked as not taking new students. ${left <= 0 ? 'Expires today.' : `Expires in ${left} day${left === 1 ? '' : 's'}.`}`
      : listing.status === 'sold'
      ? 'Sold. It no longer shows in the marketplace.'
      : listing.status === 'expired'
        ? 'Expired. Renew it to show it in the marketplace for another 30 days.'
        : listing.status === 'removed'
          ? 'Removed. It no longer shows in the marketplace.'
          : `${listing.status === 'pending' ? 'Pending. Still visible, marked as pending. ' : ''}${
              left <= 0 ? 'Expires today.' : `Expires in ${left} day${left === 1 ? '' : 's'}.`
            }`;

  return (
    <View style={{ gap: theme.space[3] }}>
      <Card variant="sunken" style={{ gap: theme.space[1] }}>
        <AppText variant="bodyStrong">{statusLabel(listing)}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {note}
          {listing.renewCount >= MAX_RENEWALS && listing.status !== 'removed' ? ` Renewed ${MAX_RENEWALS} times; post it again to keep it listed.` : ''}
        </AppText>
      </Card>

      {live && !isLesson ? <Button label="Mark as sold" onPress={onSell} /> : null}
      {listing.status === 'active' ? (
        <Button label={isLesson ? 'Pause new students' : 'Mark as pending'} variant="secondary" loading={busy === 'pending'} onPress={() => onAction('pending')} />
      ) : null}
      {listing.status === 'pending' ? (
        <Button label={isLesson ? 'Taking students again' : 'Mark as available'} variant="secondary" loading={busy === 'available'} onPress={() => onAction('available')} />
      ) : null}
      {renewable ? (
        <Button
          label={listing.status === 'sold' ? 'Relist' : listing.status === 'expired' ? 'Renew listing' : 'Renew for 30 days'}
          variant={live ? 'secondary' : 'primary'}
          loading={busy === 'renew'}
          onPress={() => onAction('renew')}
        />
      ) : null}
      {listing.status !== 'sold' && listing.status !== 'removed' ? <Button label="Edit listing" variant="secondary" onPress={onEdit} /> : null}
      {listing.status !== 'removed' ? (
        <Button label="Remove listing" variant="ghost" loading={busy === 'remove'} onPress={() => onAction('remove')} />
      ) : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
    </View>
  );
}

/** One labeled line in the lesson details card. */
function LessonFact({ icon, label, value }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={theme.space[5]} color={theme.color.icon.secondary} style={{ marginTop: theme.space[1] }} />
      <View style={{ flex: 1 }}>
        <AppText variant="caption" color="secondary">
          {label}
        </AppText>
        <AppText>{value}</AppText>
      </View>
    </View>
  );
}
