import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface InvitePreviewCardProps {
  name: string;
  sport: string;
  coverUrl: string | null;
  approveMembers: boolean;
  /** Line under the name, e.g. "Sign in or create an account to join." */
  note?: string;
}

/** "You're invited to Riverside Hawks U12 · Soccer", on the sign-in and join screens (flow plan Batch D). */
export function InvitePreviewCard({ name, sport, coverUrl, approveMembers, note }: InvitePreviewCardProps) {
  const theme = useTheme();
  return (
    <Card padded={false} accessibilityLabel={`You're invited to ${name}${sport ? `, ${sport}` : ''}`}>
      {coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
          style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.color.surface.sunken }}
          contentFit="cover"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={{ padding: theme.space[5], gap: theme.space[1] }}>
        <AppText variant="label" color="secondary">
          You're invited to
        </AppText>
        <AppText variant="heading">{name}</AppText>
        {sport ? (
          <AppText color="secondary">
            {sport}
          </AppText>
        ) : null}
        {approveMembers ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], marginTop: theme.space[2] }}>
            <Ionicons name="shield-checkmark-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
            <AppText variant="bodySmall" color="secondary" style={{ flex: 1 }}>
              An admin approves new members.
            </AppText>
          </View>
        ) : null}
        {note ? (
          <AppText variant="bodySmall" color="secondary" style={{ marginTop: theme.space[2] }}>
            {note}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}
