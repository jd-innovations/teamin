import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo';
import React from 'react';
import { Platform } from 'react-native';

/**
 * The one "Messages" glyph. iOS draws the SF Symbol `bubble.left`, the same symbol the native
 * header buttons use (TabStack), so Home and the other tabs match. Web, and iOS builds without
 * the expo-symbols native view, use the matching Ionicons bubble.
 */
export const MESSAGES_SF_SYMBOL = 'bubble.left';
const IONICON = 'chatbubble-outline';

// Checked before requiring the view so builds without the native module never touch it.
const SymbolView: typeof import('expo-symbols').SymbolView | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('SymbolModule') ? require('expo-symbols').SymbolView : null;

export function MessagesIcon({ size, color }: { size: number; color: string }) {
  const fallback = <Ionicons name={IONICON} size={size} color={color} />;
  if (!SymbolView) return fallback;
  return <SymbolView name={MESSAGES_SF_SYMBOL} size={size} tintColor={color} fallback={fallback} />;
}
