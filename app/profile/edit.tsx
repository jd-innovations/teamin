import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { CAMERA_DENIED_TEXT, canTakePhoto, takePhoto } from '@/lib/camera';
import { haptics } from '@/lib/haptics';
import { ActionMenu, AppText, Avatar, Button, ChipGrid, Screen, TextField } from '@/components';
import { SPORTS } from '@/lib/directory';
import { imageUploadErrorText, isImageUploadError } from '@/lib/imageUpload';
import { BIO_MAX, CITY_MAX, PROFILE_SPORTS_MAX, loadMyDetails, profileErrorText, saveProfile, uploadAvatar } from '@/lib/profile';
import { NEW_MEMBER_NAME, useSession } from '@/lib/session';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useTheme } from '@/theme';

/** Edit your own profile: photo, name, city, about and sports. Everything but the name is optional. */
export default function EditProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user, refreshProfile } = useSession();

  const [loaded, setLoaded] = useState(false);
  // A new account's placeholder name starts empty so it's obvious what to fill in.
  const [displayName, setDisplayName] = useState(user.displayName === NEW_MEMBER_NAME ? '' : user.displayName);
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [sports, setSports] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadMyDetails(user.id)
      .then((d) => {
        if (!active) return;
        setCity(d.city);
        setBio(d.bio);
        setSports(d.sports);
      })
      .catch(() => active && setError('Could not load your profile. You can still edit it.'))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [user.id]);

  const nameError = displayName.trim().length === 0 ? 'Enter your name.' : displayName.trim().length > 80 ? 'Keep it under 80 characters.' : undefined;

  function toggleSport(sport: string) {
    setSports((prev) => (prev.includes(sport) ? prev.filter((s) => s !== sport) : prev.length >= PROFILE_SPORTS_MAX ? prev : [...prev, sport]));
  }

  async function changePhoto(source: 'library' | 'camera' = 'library') {
    let uri: string | null = null;
    if (source === 'camera') {
      const photo = await takePhoto({ allowsEditing: true, aspect: [1, 1] });
      if (photo === 'denied') {
        setError(CAMERA_DENIED_TEXT);
        return;
      }
      uri = photo?.uri ?? null;
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
      uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
    }
    if (!uri) return;
    setUploading(true);
    setError(null);
    try {
      await uploadAvatar(uri, user.id);
      await refreshProfile();
    } catch (e) {
      haptics.error();
      setError(isImageUploadError(e) ? imageUploadErrorText(e) : profileErrorText(e));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSubmitted(true);
    if (nameError) {
      haptics.error();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveProfile(user.id, { displayName, city, bio, sports });
      await refreshProfile();
      haptics.success();
      router.back();
    } catch (e) {
      haptics.error();
      setError(profileErrorText(e));
      setSaving(false);
    }
  }

  if (!loaded) {
    return (
      <Screen background="secondary">
        <Stack.Screen options={{ title: 'Edit profile' }} />
        <ActivityIndicator color={theme.color.icon.secondary} />
      </Screen>
    );
  }

  return (
    <Screen background="secondary">
      <Stack.Screen options={{ title: 'Edit profile' }} />

      <View style={{ alignItems: 'center', marginBottom: theme.space[7] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
          onPress={isSupabaseConfigured ? () => (canTakePhoto ? setPhotoMenuOpen(true) : void changePhoto()) : undefined}
          disabled={!isSupabaseConfigured || uploading}
        >
          <Avatar name={user.displayName} uri={user.avatarUrl} size="lg" />
          {isSupabaseConfigured ? (
            <View
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: theme.space[7],
                height: theme.space[7],
                borderRadius: theme.radius.full,
                backgroundColor: theme.color.surface.inverse,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: theme.borderWidth.thick,
                borderColor: theme.color.background.secondary,
              }}
            >
              {uploading ? <ActivityIndicator size="small" color={theme.color.icon.inverse} /> : <Ionicons name="camera" size={theme.space[4]} color={theme.color.icon.inverse} />}
            </View>
          ) : null}
        </Pressable>
      </View>

      <ActionMenu
        visible={photoMenuOpen}
        title="Profile photo"
        options={[
          { label: 'Take photo', onPress: () => void changePhoto('camera') },
          { label: 'Choose from library', onPress: () => void changePhoto('library') },
        ]}
        onClose={() => setPhotoMenuOpen(false)}
      />

      <TextField label="Name" value={displayName} onChangeText={setDisplayName} error={submitted ? nameError : undefined} maxLength={80} autoComplete="name" style={{ marginBottom: theme.space[5] }} />
      <TextField
        label="City (optional)"
        placeholder="Austin, TX"
        hint="City or neighborhood only. Members can see it."
        value={city}
        onChangeText={setCity}
        maxLength={CITY_MAX}
        style={{ marginBottom: theme.space[5] }}
      />
      <TextField
        label="About (optional)"
        placeholder="What you play, how long, what you're looking for"
        hint={`${bio.length}/${BIO_MAX}`}
        value={bio}
        onChangeText={setBio}
        maxLength={BIO_MAX}
        multiline
        style={{ marginBottom: theme.space[7] }}
      />

      <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
        {`SPORTS (UP TO ${PROFILE_SPORTS_MAX})`}
      </AppText>
      <ChipGrid options={SPORTS.map((s) => ({ value: s, label: s }))} value={sports} onChange={toggleSport} />

      <View style={{ marginTop: theme.space[7] }}>
        {error ? (
          <AppText variant="bodySmall" style={{ marginBottom: theme.space[4] }}>
            {error}
          </AppText>
        ) : null}
        <Button label="Save" onPress={() => void save()} loading={saving} disabled={uploading} />
        <Button label="Cancel" variant="ghost" onPress={() => router.back()} disabled={saving} style={{ marginTop: theme.space[3] }} />
      </View>
    </Screen>
  );
}
