import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CAMERA_DENIED_TEXT, canTakePhoto, takePhoto } from '@/lib/camera';
import { haptics } from '@/lib/haptics';
import { sizedImageUrl } from '@/lib/imageSize';
import {
  AVAILABILITY_MAX,
  LESSON_FORMAT_LABEL,
  LESSON_LEVEL_LABEL,
  LESSON_LEVELS,
  LESSON_MINUTES,
  LESSON_MODE_LABEL,
  LESSON_PRICE_UNIT_LABEL,
  lessonFormErrors,
  lessonLengthText,
  type LessonDetails,
  type LessonFormat,
  type LessonLevel,
  type LessonMode,
  type LessonPriceUnit,
  type ListingKind,
} from '@/lib/lessons';
import { CONDITION_LABEL, categoryLabel, useListings, type ListingCondition, type ListingPhoto } from '@/lib/listings';
import { useTheme } from '@/theme';

import { ActionMenu } from './ActionMenu';
import { AppText } from './AppText';
import { Button } from './Button';
import { ChipGrid } from './ChipGrid';
import { LocationPicker, resolveLocation, type PickedLocation } from './LocationPicker';
import { OptionList } from './OptionList';
import { TextField } from './TextField';
import { Toggle } from './Toggle';

const MAX_PHOTOS = 6;
const CONDITIONS = (Object.keys(CONDITION_LABEL) as ListingCondition[]).map((value) => ({ value, label: CONDITION_LABEL[value] }));
const options = <T extends string>(labels: Record<T, string>, order: T[]) => order.map((value) => ({ value, label: labels[value] }));
const PRICE_UNITS = options(LESSON_PRICE_UNIT_LABEL, ['hour', 'session', 'package', 'free']);
const FORMATS = options(LESSON_FORMAT_LABEL, ['private', 'small_group', 'clinic']);
const MODES = options(LESSON_MODE_LABEL, ['in_person', 'online', 'both']);
const LEVELS = options(LESSON_LEVEL_LABEL, LESSON_LEVELS);
const LENGTHS = LESSON_MINUTES.map((m) => ({ value: String(m), label: lessonLengthText(m) }));

export interface ListingFormValues {
  kind: ListingKind;
  categoryId: string;
  title: string;
  description: string;
  priceCents: number;
  /** Gear only. */
  condition: ListingCondition | null;
  /** Lessons only. */
  lesson: LessonDetails | null;
  adultConfirmed: boolean;
  locationText: string;
  latitude: number | null;
  longitude: number | null;
  /** In display order. Existing photos carry their storage path; new ones only a local uri. */
  photos: ListingPhoto[];
}

export interface ListingFormProps {
  initial?: Partial<ListingFormValues>;
  /** Editing: the kind can't change (the database refuses too). New listings show the Gear | Lesson switch. */
  kindLocked?: boolean;
  submitLabel: string;
  /** Throw an Error with a user-facing message to show it under the form. */
  onSubmit: (values: ListingFormValues, onProgress: (text: string | null) => void) => Promise<void>;
  onCancel: () => void;
}

/** The listing form for gear and lessons, shared by "New listing" and "Edit listing" (docs/lessons-design.md). */
export function ListingForm({ initial, kindLocked = false, submitLabel, onSubmit, onCancel }: ListingFormProps) {
  const theme = useTheme();
  const { categories } = useListings();
  const [kind, setKind] = useState<ListingKind>(initial?.kind ?? 'gear');
  const lessonInit = initial?.lesson ?? null;
  const [priceUnit, setPriceUnit] = useState<LessonPriceUnit>(lessonInit?.priceUnit ?? 'hour');
  const [sessions, setSessions] = useState(lessonInit?.sessions ? String(lessonInit.sessions) : '4');
  const [format, setFormat] = useState<LessonFormat>(lessonInit?.format ?? 'private');
  const [minutes, setMinutes] = useState<number>(lessonInit?.minutes ?? 60);
  const [levels, setLevels] = useState<LessonLevel[]>(lessonInit?.levels ?? ['beginner']);
  const [mode, setMode] = useState<LessonMode>(lessonInit?.mode ?? 'in_person');
  const [availability, setAvailability] = useState(lessonInit?.availability ?? '');
  const [adultConfirmed, setAdultConfirmed] = useState(initial?.adultConfirmed ?? false);
  const isLesson = kind === 'lesson';

  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [price, setPrice] = useState(initial?.priceCents !== undefined ? String(initial.priceCents / 100) : '');
  const [categoryId, setCategoryId] = useState<string>(initial?.categoryId ?? '');
  const [condition, setCondition] = useState<ListingCondition>(initial?.condition ?? 'good');
  const [locationText, setLocationText] = useState(initial?.locationText ?? '');
  const [picked, setPicked] = useState<PickedLocation | null>(
    initial?.latitude != null && initial.longitude != null
      ? { coords: { latitude: initial.latitude, longitude: initial.longitude }, query: (initial.locationText ?? '').trim() }
      : null,
  );
  const [mapRemoved, setMapRemoved] = useState(false);
  const [photos, setPhotos] = useState<ListingPhoto[]>(initial?.photos ?? []);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | undefined>();

  const priceCents = isLesson && priceUnit === 'free' ? 0 : Math.round(Number(price.replace(/[^0-9.]/g, '')) * 100);
  const lessonErrors = isLesson
    ? lessonFormErrors({ priceText: price, priceUnit, sessionsText: sessions, levels, availability, adultConfirmed: kindLocked || adultConfirmed })
    : {};
  const errors = {
    title: title.trim().length < 3 ? 'Give it a short title.' : undefined,
    price: isLesson ? lessonErrors.price : price.trim() === '' || Number.isNaN(priceCents) || priceCents < 0 ? 'Enter a price, or 0 for free.' : undefined,
    category: !categoryId ? (isLesson ? 'Pick a sport.' : 'Pick a category.') : undefined,
    sessions: lessonErrors.sessions,
    levels: lessonErrors.levels,
    availability: lessonErrors.availability,
    adult: lessonErrors.adult,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : undefined);

  async function shootPhoto() {
    const photo = await takePhoto();
    if (photo === 'denied') setSubmitError(CAMERA_DENIED_TEXT);
    else if (photo) setPhotos((prev) => [...prev, { uri: photo.uri, path: null }].slice(0, MAX_PHOTOS));
  }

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
    setPhotos((prev) => [...prev, ...result.assets.map((a) => ({ uri: a.uri, path: null }))].slice(0, MAX_PHOTOS));
  }

  async function submit() {
    setSubmitted(true);
    if (hasErrors) {
      haptics.error();
      return;
    }
    setSaving(true);
    setSubmitError(undefined);
    try {
      // Online-only lessons have no place, so no map pin either.
      const onlineOnly = isLesson && mode === 'online';
      const coords = onlineOnly ? null : await resolveLocation(locationText, picked, mapRemoved);
      const lesson: LessonDetails | null = isLesson
        ? { format, minutes, priceUnit, sessions: priceUnit === 'package' ? Number(sessions) : null, levels, mode, availability: availability.trim() }
        : null;
      await onSubmit(
        {
          kind,
          categoryId,
          title,
          description,
          priceCents,
          condition: isLesson ? null : condition,
          lesson,
          adultConfirmed: kindLocked || adultConfirmed,
          locationText: onlineOnly ? '' : locationText,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          photos,
        },
        setProgress,
      );
    } catch (e) {
      haptics.error();
      setSubmitError(e instanceof Error && e.message ? e.message : 'Could not save. Check your connection and try again.');
      setSaving(false);
      setProgress(null);
    }
  }

  return (
    <>
      {kindLocked ? null : (
        <View style={{ marginBottom: theme.space[7] }}>
          <SectionTitle>What are you listing?</SectionTitle>
          <ChipGrid
            options={[
              { value: 'gear', label: 'Gear' },
              { value: 'lesson', label: 'Lessons or coaching' },
            ]}
            value={kind}
            onChange={(v) => {
              setKind(v as ListingKind);
              setSubmitted(false);
            }}
          />
        </View>
      )}

      <SectionTitle>{isLesson ? 'Photos (optional)' : 'Photos'}</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3], marginBottom: theme.space[7] }}>
        {photos.map((photo, i) => (
          <Pressable
            key={photo.uri}
            accessibilityRole="button"
            accessibilityLabel={`Remove photo ${i + 1}`}
            onPress={() => setPhotos((prev) => prev.filter((p) => p.uri !== photo.uri))}
            style={{ width: theme.space[11] + theme.space[8], aspectRatio: 1, borderRadius: theme.radius.md, overflow: 'hidden' }}
          >
            <Image source={{ uri: sizedImageUrl(photo.uri, 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ position: 'absolute', top: theme.space[1], right: theme.space[1], borderRadius: theme.radius.full, backgroundColor: theme.color.surface.inverse, padding: theme.space[1] }}>
              <Ionicons name="close" size={theme.space[5]} color={theme.color.icon.inverse} />
            </View>
            {i === 0 ? (
              <View style={{ position: 'absolute', bottom: theme.space[1], left: theme.space[1], borderRadius: theme.radius.sm, backgroundColor: theme.color.surface.inverse, paddingHorizontal: theme.space[2] }}>
                <AppText variant="caption" color="inverse">
                  Cover
                </AppText>
              </View>
            ) : null}
          </Pressable>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photos"
            onPress={() => (canTakePhoto ? setAddMenuOpen(true) : void addPhotos())}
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

      <ActionMenu
        visible={addMenuOpen}
        title="Add photos"
        options={[
          { label: 'Take photo', onPress: () => void shootPhoto() },
          { label: 'Choose from library', onPress: () => void addPhotos() },
        ]}
        onClose={() => setAddMenuOpen(false)}
      />

      {isLesson ? (
        <>
      <SectionTitle>Details</SectionTitle>
      <TextField label="Title" placeholder="Private tennis lessons for beginners" value={title} onChangeText={setTitle} error={show('title')} style={{ marginBottom: theme.space[5] }} />
      <TextField
        label="Description"
        placeholder="Your experience, what a lesson covers, the ages you coach"
        value={description}
        onChangeText={setDescription}
        multiline
        style={{ marginBottom: theme.space[7] }}
      />

      <SectionTitle>Price</SectionTitle>
      <ChipGrid options={PRICE_UNITS} value={priceUnit} onChange={(v) => setPriceUnit(v as LessonPriceUnit)} />
      {priceUnit !== 'free' ? (
        <View style={{ flexDirection: 'row', gap: theme.space[3], marginTop: theme.space[4] }}>
          <TextField
            label={priceUnit === 'package' ? 'Package price (USD)' : priceUnit === 'hour' ? 'Price per hour (USD)' : 'Price per lesson (USD)'}
            placeholder="60"
            value={price}
            onChangeText={setPrice}
            error={show('price')}
            keyboardType="decimal-pad"
            style={{ flex: 1 }}
          />
          {priceUnit === 'package' ? (
            <TextField label="Lessons" placeholder="4" value={sessions} onChangeText={(v) => setSessions(v.replace(/\D/g, ''))} error={show('sessions')} keyboardType="number-pad" maxLength={2} style={{ flex: 1 }} />
          ) : null}
        </View>
      ) : (
        <AppText variant="caption" color="secondary" style={{ marginTop: theme.space[3] }}>
          Shown as a free intro session.
        </AppText>
      )}

      <SectionTitle style={{ marginTop: theme.space[7] }}>Format</SectionTitle>
      <ChipGrid options={FORMATS} value={format} onChange={(v) => setFormat(v as LessonFormat)} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Length</SectionTitle>
      <ChipGrid options={LENGTHS} value={String(minutes)} onChange={(v) => setMinutes(Number(v))} />

      <SectionTitle style={{ marginTop: theme.space[7] }}>Levels you teach</SectionTitle>
      <ChipGrid
        options={LEVELS}
        value={levels}
        onChange={(v) => {
          const level = v as LessonLevel;
          setLevels((prev) => (prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level]));
        }}
      />
      {show('levels') ? (
        <AppText variant="caption" style={{ marginTop: theme.space[2] }}>
          {show('levels')}
        </AppText>
      ) : null}

      <SectionTitle style={{ marginTop: theme.space[7] }}>Where</SectionTitle>
      <ChipGrid options={MODES} value={mode} onChange={(v) => setMode(v as LessonMode)} />
      {mode !== 'online' ? (
        <>
          <TextField
            label="Venue or area"
            hint="A public court, field or facility, or a neighborhood. Never your home address."
            placeholder="Lakewood Park courts"
            value={locationText}
            onChangeText={setLocationText}
            style={{ marginTop: theme.space[4], marginBottom: theme.space[4] }}
          />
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
        </>
      ) : null}

      <TextField
        label="Availability (optional)"
        placeholder="Weekday evenings, Saturday mornings"
        value={availability}
        onChangeText={setAvailability}
        error={show('availability')}
        maxLength={AVAILABILITY_MAX}
        style={{ marginTop: theme.space[7], marginBottom: theme.space[7] }}
      />

      <SectionTitle>Sport</SectionTitle>
      <OptionList options={categories.map((c) => ({ value: c.id, label: categoryLabel(c.name, 'lesson') }))} value={categoryId} onChange={setCategoryId} />
      {show('category') ? (
        <AppText variant="caption" style={{ marginTop: theme.space[2] }}>
          {show('category')}
        </AppText>
      ) : null}

      {kindLocked ? null : (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: adultConfirmed }}
          accessibilityLabel="I'm 18 or older and I'll follow the Community Guidelines when coaching"
          onPress={() => {
            haptics.selection();
            setAdultConfirmed((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], marginTop: theme.space[7] }}
        >
          <AppText style={{ flex: 1 }}>I&apos;m 18 or older and I&apos;ll follow the Community Guidelines when coaching.</AppText>
          <Toggle on={adultConfirmed} />
        </Pressable>
      )}
      {show('adult') ? (
        <AppText variant="caption" style={{ marginTop: theme.space[2] }}>
          {show('adult')}
        </AppText>
      ) : null}
      <AppText variant="caption" color="tertiary" style={{ marginTop: theme.space[4] }}>
        TeamIn doesn&apos;t handle payment or check backgrounds. Families arrange lessons with you directly.
      </AppText>

        </>
      ) : (
        <>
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

        </>
      )}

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
        <Button label={submitLabel} onPress={() => void submit()} loading={saving} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} disabled={saving} style={{ marginTop: theme.space[3] }} />
      </View>
    </>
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
