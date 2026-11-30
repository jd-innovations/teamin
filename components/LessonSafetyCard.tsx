import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';

import { LESSON_SAFETY_SHORT, LESSON_SAFETY_TIPS } from '@/lib/lessons';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

/**
 * Safety tips before anyone contacts a coach (docs/lessons-design.md). The full card sits above "Message coach"; the
 * compact line sits under the listing strip in lesson chats.
 */
export function LessonSafetyCard({ compact = false }: { compact?: boolean }) {
  const theme = useTheme();
  if (compact) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
        <Ionicons name="shield-checkmark-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
        <AppText variant="bodySmall" color="secondary" style={{ flex: 1 }}>
          {LESSON_SAFETY_SHORT}
        </AppText>
      </View>
    );
  }
  return (
    <Card variant="sunken" style={{ marginBottom: theme.space[4], gap: theme.space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <Ionicons name="shield-checkmark-outline" size={theme.space[5]} color={theme.color.icon.primary} />
        <AppText variant="bodyStrong">Lesson safety</AppText>
      </View>
      {LESSON_SAFETY_TIPS.map((tip) => (
        <AppText key={tip} variant="bodySmall" color="secondary">
          {`• ${tip}`}
        </AppText>
      ))}
    </Card>
  );
}
