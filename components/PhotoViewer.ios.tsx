import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';

import { useTheme } from '@/theme';

import { PhotoViewerChrome } from './PhotoViewerChrome';

export interface PhotoViewerProps {
  visible: boolean;
  /** Photo URLs, already sized for zooming (sizedImageUrl(url, 'zoom')). */
  uris: string[];
  initialIndex?: number;
  onClose: () => void;
}

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;

/**
 * iOS full-screen photo viewer. Pinch-to-zoom and panning come from UIScrollView's own zooming
 * (maximumZoomScale), so no gesture library or native build is needed. Double-tap zooms in at the
 * tapped point or back out; swipe between photos when not zoomed. Web: PhotoViewer.tsx.
 */
export function PhotoViewer({ visible, uris, initialIndex = 0, onClose }: PhotoViewerProps) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (visible) {
      setIndex(initialIndex);
      setZoomed(false);
    }
  }, [visible, initialIndex]);

  return (
    // No animation: see Sheet.
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: theme.color.photoViewer }}>
        <ScrollView
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed && uris.length > 1}
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: initialIndex * width, y: 0 }}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {uris.map((uri, i) => (
            <ZoomablePhoto
              key={i}
              uri={uri}
              width={width}
              height={height}
              active={i === index}
              label={uris.length > 1 ? `Photo ${i + 1} of ${uris.length}` : 'Photo'}
              onZoomChange={setZoomed}
            />
          ))}
        </ScrollView>
        <PhotoViewerChrome index={index} count={uris.length} onClose={onClose} />
      </View>
    </Modal>
  );
}

function ZoomablePhoto({
  uri,
  width,
  height,
  active,
  label,
  onZoomChange,
}: {
  uri: string;
  width: number;
  height: number;
  active: boolean;
  label: string;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const ref = useRef<ScrollView>(null);
  const scale = useRef(1);
  const lastTap = useRef(0);

  // A photo swiped away goes back to fit, so it isn't still zoomed when you come back to it.
  useEffect(() => {
    if (!active && scale.current > 1) {
      ref.current?.scrollResponderZoomTo({ x: 0, y: 0, width, height, animated: false });
      scale.current = 1;
    }
  }, [active, width, height]);

  function onTap(e: GestureResponderEvent) {
    const now = Date.now();
    if (now - lastTap.current > DOUBLE_TAP_MS) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;
    if (scale.current > 1.05) {
      ref.current?.scrollResponderZoomTo({ x: 0, y: 0, width, height, animated: true });
      return;
    }
    const w = width / DOUBLE_TAP_ZOOM;
    const h = height / DOUBLE_TAP_ZOOM;
    const { locationX, locationY } = e.nativeEvent;
    ref.current?.scrollResponderZoomTo({ x: locationX - w / 2, y: locationY - h / 2, width: w, height: h, animated: true });
  }

  return (
    <ScrollView
      ref={ref}
      style={{ width, height }}
      contentContainerStyle={{ width, height }}
      minimumZoomScale={1}
      maximumZoomScale={MAX_ZOOM}
      bouncesZoom
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={(e) => {
        const z = e.nativeEvent.zoomScale ?? 1;
        scale.current = z;
        if (active) onZoomChange(z > 1.01);
      }}
    >
      <Pressable onPress={onTap} accessibilityRole="image" accessibilityLabel={label} accessibilityHint="Double-tap to zoom" style={{ width, height }}>
        <Image source={{ uri }} style={{ width, height }} contentFit="contain" transition={150} accessibilityIgnoresInvertColors />
      </Pressable>
    </ScrollView>
  );
}
