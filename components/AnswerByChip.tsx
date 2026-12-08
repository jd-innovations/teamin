import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

/** "Answer by Thu 10:00 AM" / "Was due Thu 10:00 AM" next to an unanswered event (lib/answerBy). */
export function AnswerByChip({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityLabel={text}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[1],
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
      }}
    >
      <Ionicons name="time-outline" size={theme.space[4]} color={theme.color.icon.primary} />
      <AppText variant="label">{text}</AppText>
    </View>
  );
}
