import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, View, type PressableProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'destructiveGhost';
  size?: 'md' | 'sm';
  loading?: boolean;
  /** Optional Ionicons glyph before the label. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Stretch to the container width. Default true for md, false for sm. */
  fullWidth?: boolean;
  /** Layout-only overrides (margins, flex). */
  style?: Omit<ViewStyle, 'backgroundColor' | 'borderColor' | 'padding' | 'paddingHorizontal' | 'paddingVertical'>;
}

/** Standard action button. Every variant maps directly to `color.action.*` tokens; destructiveGhost is a red label with no fill. */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  fullWidth = size === 'md',
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const action = theme.color.action[variant];
  const isDisabled = disabled || loading;
  const textColor = variant === 'primary' || variant === 'destructive' ? 'inverse' : variant === 'destructiveGhost' ? 'danger' : 'primary';

  return (
    <Pressable
      {...rest}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => ({
        backgroundColor: pressed ? action.backgroundPressed : action.background,
        borderColor: variant === 'secondary' ? theme.color.action.secondary.border : 'transparent',
        borderWidth: theme.borderWidth.thin,
        borderRadius: theme.radius.md,
        minHeight: theme.layout.minTouchTarget,
        paddingHorizontal: size === 'md' ? theme.space[6] : theme.space[4],
        paddingVertical: size === 'md' ? theme.space[4] : theme.space[2],
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: fullWidth ? 'stretch' : 'flex-start',
        opacity: isDisabled ? theme.opacity.disabled : 1,
        ...style,
      })}
    >
      {loading ? (
        <ActivityIndicator color={theme.color.text[textColor]} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          {icon ? <Ionicons name={icon} size={size === 'md' ? theme.space[5] : theme.space[4]} color={theme.color.text[textColor]} /> : null}
          <AppText variant={size === 'md' ? 'bodyStrong' : 'label'} color={textColor}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}
