import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Button, LocationPicker, OptionList, resolveLocation, Screen, TextField, type PickedLocation } from '@/components';
import { CONDITION_LABEL, useListings, type ListingCondition } from '@/lib/listings';
import { useTheme } from '@/theme';

const MAX_PHOTOS = 6;
const CONDITIONS = (Object.keys(CONDITION_LABEL) as ListingCondition[]).map((value) => ({ value, label: CONDITION_LABEL[value] }));

export default function CreateListingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { categories, createListing } = useListings();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [condition, setCondition] = useState<ListingCondition>('good');
  const [locationText, setLocationText] = useState('');
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [mapRemoved, setMapRemoved] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const priceCents = Math.round(Number(price.replace(/[^0-9.]/g, '')) * 100);
  const errors = {
    title: title.trim().length < 3 ? 'Give it a short title.' : undefined,
    price: price.trim() === '' || Number.isNaN(priceCents) || priceCents < 0 ? 'Enter a price, or 0 for free.' : undefined,
    category: !categoryId ? 'Pick a category.' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : undefined);

  async function addPhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      quality: 0.8,
    });
    if (result.canceled) return;
    setPhotos((prev) => [...prev, ...result.assets.map((a) => a.uri)].slice(0, MAX_PHOTOS));
  }

  async function onSubmit() {
    setSubmitted(true);
    if (hasErrors) return;
    setSaving(true);
    setSubmitError(undefined);
    try {
      const coords = await resolveLocation(locationText, picked, mapRemoved);
      const listing = await createListing(
        { categoryId, title, description, priceCents, condition, locationText, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null, imageUris: photos },
        (done, total) => setProgress(total > 0 ? `Uploading photo ${Math.min(done + 1, total)} of ${total}` : null),
      );
      router.replace({ pathname: '/listings/[id]', params: { id: listing.id } });
    } catch {
      setSubmitError('Could not post the listing. Check your connection and try again.');
      setSaving(false);
      setProgress(null);
    }
  }

  return (
    <Screen background="secondary">
      <SectionTitle>Photos</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3], marginBottom: theme.space[7] }}>
        {photos.map((uri, i) => (
          <Pressable
            key={uri}
            accessibilityRole="button"
            accessibilityLabel={`Remove photo ${i + 1}`}
            onPress={() => setPhotos((prev) => prev.filter((p) => p !== uri))}
            style={{ width: theme.space[11] + theme.space[8], aspectRatio: 1, borderRadius: theme.radius.md, overflow: 'hidden' }}
          >
            <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ position: 'absolute', top: theme.space[1], right: theme.space[1], borderRadius: theme.radius.full, backgroundColor: theme.color.surface.inverse, padding: theme.space[1] }}>
              <Ionicons name="close" size={theme.space[5]} color={theme.color.icon.inverse} />
            </View>
          </Pressable>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photos"
            onPress={() => void addPhotos()}
            style={({ pressed }) => ({
              width: theme.space[11] + theme.space[8],
              aspectRatio: 1,
              borderRadius: theme.radius.md,
              borderWidth: theme.borderWidth.thin,
              borderStyle: 'dashed',
              borderColor: theme.color.border.strong,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
            })}
          >
            <Ionicons name="camera-outline" size={theme.space[8]} color={theme.color.icon.secondary} />
            <AppText variant="caption" color="secondary">
              Add
            </AppText>
          </Pressable>
        ) : null}
      </View>

      <SectionTitle>Details</SectionTitle>
      <TextField label="Title" placeholder="Youth soccer cleats, size 4" value={title} onChangeText={setTitle} error={show('title')} style={{ marginBottom: theme.space[5] }} />
      <TextField label="Price (USD)" placeholder="25" value={price} onChangeText={setPrice} error={show('price')} keyboardType="decimal-pad" hint="Enter 0 to give it away." style={{ marginBottom: theme.space[5] }} />
      <TextField label="Description" placeholder="Brand, size, age, anything a buyer should know" value={description} onChangeText={setDescription} multiline style={{ marginBottom: theme.space[5] }} />
      <TextField
        label="Pickup area"
        hint="Neighborhood, city or ZIP code. Don't enter your home address."
        placeholder="South Austin"
        value={locationText}
        onChangeText={setLocationText}
        style={{ marginBottom: theme.space[4] }}
      />
      <View style={{ marginBottom: theme.space[7] }}>
        <LocationPicker
          query={locationText}
          name={locationText.trim()}
          value={picked}
          approximate
          onChange={(value) => {
            setPicked(value);
            setMapRemoved(value === null);
          }}
        />
      </View>

      <SectionTitle>Condition</SectionTitle>
      <OptionList options={CONDITIONS} value={condition} onChange={setCondition} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Category</SectionTitle>
      <OptionList options={categories.map((c) => ({ value: c.id, label: c.name }))} value={categoryId} onChange={setCategoryId} />
      {show('category') ? (
        <AppText variant="caption" style={{ marginTop: theme.space[2] }}>
          {show('category')}
        </AppText>
      ) : null}

      <View style={{ marginTop: theme.space[7] }}>
        {submitError ? (
          <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
            {submitError}
          </AppText>
        ) : null}
        {progress ? (
          <AppText variant="bodySmall" color="secondary" align="center" style={{ marginBottom: theme.space[3] }}>
            {progress}
          </AppText>
        ) : null}
        <Button label="Post listing" onPress={onSubmit} loading={saving} />
        <Button label="Cancel" variant="ghost" onPress={() => router.back()} disabled={saving} style={{ marginTop: theme.space[3] }} />
      </View>
    </Screen>
  );
}

function SectionTitle({ children, style }: { children: string; style?: { marginTop?: number } }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3], ...style }}>
      {children.toUpperCase()}
    </AppText>
  );
}
