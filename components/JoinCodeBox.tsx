import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface JoinCodeBoxProps {
  code: string;
  /** Short label inside the box, where nothing above it says what the code is. */
  label?: string;
  /** Called after the code was copied. */
  onCopied?: () => void;
}

/**
 * A team's join code in a soft box; tapping anywhere on it copies the code. Codes are 6 to 12 characters, so on iOS
 * the text shrinks to stay on one line, and on web (which can't shrink text) it wraps instead of being cut off.
 */
export function JoinCodeBox({ code, label, onCopied }: JoinCodeBoxProps) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    await Clipboard.setStringAsync(code);
    haptics.tap();
    setCopied(true);
    onCopied?.();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Join code copied' : `Copy join code ${code.split('').join(' ')}`}
      onPress={() => void copy()}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: theme.layout.minTouchTarget,
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: theme.color.background.tertiary,
        // In dark mode a sheet is the same gray as the box; the border keeps it visible.
        borderWidth: theme.borderWidth.thin,
        borderColor: theme.color.border.default,
        opacity: pressed ? theme.opacity.pressed : 1,
      })}
    >
      {label ? <AppText color="secondary">{label}</AppText> : null}
      <View style={{ flex: 1 }}>
        <AppText variant="title" numberOfLines={Platform.OS === 'web' ? undefined : 1} adjustsFontSizeToFit minimumFontScale={0.5}>
          {code}
        </AppText>
      </View>
      {/* Only the icon changes, at the same size, so a long code doesn't shrink or wrap when it's copied. */}
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={theme.space[6]} color={theme.color.icon.primary} />
    </Pressable>
  );
}
