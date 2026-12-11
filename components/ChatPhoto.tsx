import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { useMessages } from '@/lib/messages';
import { useTheme } from '@/theme';

import { useMessageMenu } from './messageMenuContext';

export interface ChatPhotoProps {
  /** Storage path in the private chat-images bucket, once uploaded. */
  path?: string;
  /** The picked file, shown while uploading (and right after, until the signed URL loads). */
  localUri?: string;
  width?: number;
  height?: number;
  /** Called with the shown URL and, once uploaded, the storage path (for a larger copy). */
  onPress?: (uri: string, path?: string) => void;
}

/**
 * A photo in a chat. Private files are read through a short-lived signed URL
 * (members only); the aspect ratio comes from the stored size so the bubble
 * doesn't jump while loading.
 */
export function ChatPhoto({ path, localUri, width, height, onPress }: ChatPhotoProps) {
  const theme = useTheme();
  const { photoUrl } = useMessages();
  const menu = useMessageMenu();
  const [remote, setRemote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!path || localUri) return;
    let active = true;
    photoUrl(path)
      .then((url) => active && setRemote(url))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [path, localUri, photoUrl]);

  const uri = localUri ?? remote;
  const ratio = width && height ? Math.min(Math.max(width / height, 0.5), 2) : 4 / 3;

  return (
    <Pressable
      accessibilityRole={uri && onPress ? 'imagebutton' : 'image'}
      accessibilityLabel="Photo"
      disabled={!uri || !onPress}
      onPress={() => {
        if (!uri) return;
        // Inside a message: wait out a possible double-tap (❤️) before opening.
        if (menu) menu.tap(() => onPress?.(uri, path));
        else onPress?.(uri, path);
      }}
      onLongPress={menu?.open}
      delayLongPress={300}
      style={{
        width: theme.space[11] * 4,
        maxWidth: '100%',
        aspectRatio: ratio,
        borderRadius: theme.radius.lg,
        overflow: 'hidden',
        backgroundColor: theme.color.surface.sunken,
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {failed ? null : <ActivityIndicator color={theme.color.icon.secondary} />}
        </View>
      )}
    </Pressable>
  );
}
