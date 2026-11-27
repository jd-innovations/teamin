import { useRouter, type Href } from 'expo-router';
import React, { useMemo } from 'react';
import { Linking, Text } from 'react-native';

import { inAppPath, splitLinks } from '@/lib/links';

import { AppText, type AppTextProps } from './AppText';

/**
 * Text with tappable http(s) links (chat messages). TeamIn addresses (jointeamin.com) open in the
 * app; anything else opens in the browser (a new tab on web). Other schemes stay plain text.
 */
export function LinkedText({ children, ...rest }: Omit<AppTextProps, 'children'> & { children: string }) {
  const router = useRouter();
  const parts = useMemo(() => splitLinks(children), [children]);
  if (!parts.some((p) => p.url)) return <AppText {...rest}>{children}</AppText>;

  function open(url: string) {
    const path = inAppPath(url);
    if (path) router.push(path as Href);
    else void Linking.openURL(url).catch(() => undefined);
  }

  return (
    <AppText {...rest}>
      {parts.map((part, i) =>
        part.url ? (
          <Text key={i} accessibilityRole="link" onPress={() => open(part.url!)} style={{ textDecorationLine: 'underline' }}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </AppText>
  );
}
