import { Image } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';

import { useTheme } from '@/theme';

import { PhotoViewerChrome } from './PhotoViewerChrome';

export interface PhotoViewerProps {
  visible: boolean;
  /** Photo URLs, already sized for zooming (sizedImageUrl(url, 'zoom')). */
  uris: string[];
  initialIndex?: number;
  onClose: () => void;
}

interface View2D {
  scale: number;
  x: number;
  y: number;
}

const FIT: View2D = { scale: 1, x: 0, y: 0 };
const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
/** Movement (px) under which a pointer-up counts as a tap, and over which a quick drag is a swipe. */
const TAP_SLOP = 10;
const SWIPE_DISTANCE = 60;
const SWIPE_MS = 600;
const WHEEL_SPEED = 0.002;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Keeps the zoomed photo from being dragged off screen. */
function bounded(v: View2D, w: number, h: number): View2D {
  const scale = clamp(v.scale, 1, MAX_ZOOM);
  const maxX = ((scale - 1) * w) / 2;
  const maxY = ((scale - 1) * h) / 2;
  return { scale, x: clamp(v.x, -maxX, maxX), y: clamp(v.y, -maxY, maxY) };
}

/**
 * Web full-screen photo viewer: pinch (touch screens), scroll wheel or trackpad, double-click /
 * double-tap to zoom at a point, drag to pan, swipe or arrow keys between photos, Escape to close.
 * Gestures are DOM pointer events on the stage, since react-native-web has no zooming ScrollView.
 * iOS: PhotoViewer.ios.tsx.
 */
export function PhotoViewer({ visible, uris, initialIndex = 0, onClose }: PhotoViewerProps) {
  const theme = useTheme();
  const [index, setIndex] = useState(initialIndex);
  const [view, setView] = useState<View2D>(FIT);
  const viewRef = useRef(view);
  viewRef.current = view;
  // Callback ref: the stage only exists while the Modal is open, so gestures attach when it mounts.
  const [node, setNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (visible) setIndex(initialIndex);
  }, [visible, initialIndex]);
  useEffect(() => setView(FIT), [index, visible]);

  const go = useCallback((step: number) => setIndex((i) => clamp(i + step, 0, Math.max(0, uris.length - 1))), [uris.length]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, go, onClose]);

  useEffect(() => {
    if (!node) return;
    node.style.touchAction = 'none';

    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { distance: number; scale: number } | null = null;
    let drag: { x: number; y: number; vx: number; vy: number; t: number; moved: number } | null = null;
    let lastTap = 0;

    const zoomAt = (next: number, clientX: number, clientY: number) => {
      const r = node.getBoundingClientRect();
      const v = viewRef.current;
      const scale = clamp(next, 1, MAX_ZOOM);
      // Keep the point under the cursor (or between the fingers) where it is.
      const px = clientX - r.left - r.width / 2;
      const py = clientY - r.top - r.height / 2;
      const k = scale / v.scale;
      setView(bounded({ scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, r.width, r.height));
    };

    const pair = () => {
      const [a, b] = [...pointers.values()];
      return { distance: Math.hypot(a!.x - b!.x, a!.y - b!.y), cx: (a!.x + b!.x) / 2, cy: (a!.y + b!.y) / 2 };
    };

    const onDown = (e: PointerEvent) => {
      node.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        pinch = { distance: pair().distance || 1, scale: viewRef.current.scale };
        drag = null;
      } else if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y, t: Date.now(), moved: 0 };
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        const p = pair();
        zoomAt((pinch.scale * p.distance) / pinch.distance, p.cx, p.cy);
      } else if (drag) {
        drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
        if (viewRef.current.scale > 1) {
          const r = node.getBoundingClientRect();
          setView(bounded({ scale: viewRef.current.scale, x: drag.vx + e.clientX - drag.x, y: drag.vy + e.clientY - drag.y }, r.width, r.height));
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size > 0 || !drag) return;
      const d = drag;
      drag = null;
      const now = Date.now();
      if (d.moved < TAP_SLOP) {
        // Double-tap or double-click: zoom in at the point, or back to fit.
        if (now - lastTap < DOUBLE_TAP_MS) {
          lastTap = 0;
          if (viewRef.current.scale > 1.05) setView(FIT);
          else zoomAt(DOUBLE_TAP_ZOOM, e.clientX, e.clientY);
        } else {
          lastTap = now;
        }
        return;
      }
      const dx = e.clientX - d.x;
      if (viewRef.current.scale <= 1 && Math.abs(dx) > SWIPE_DISTANCE && now - d.t < SWIPE_MS) go(dx < 0 ? 1 : -1);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(viewRef.current.scale * Math.exp(-e.deltaY * WHEEL_SPEED), e.clientX, e.clientY);
    };
    const noDrag = (e: Event) => e.preventDefault();

    node.addEventListener('pointerdown', onDown);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerup', onUp);
    node.addEventListener('pointercancel', onUp);
    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('dragstart', noDrag);
    return () => {
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('dragstart', noDrag);
    };
  }, [node, go]);

  const uri = uris[index];

  return (
    // No animation: see Sheet.
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.color.photoViewer }}>
        <View
          ref={(n) => setNode(n as unknown as HTMLElement | null)}
          accessibilityRole="image"
          accessibilityLabel={uris.length > 1 ? `Photo ${index + 1} of ${uris.length}` : 'Photo'}
          style={{ flex: 1, overflow: 'hidden', cursor: view.scale > 1 ? 'grab' : 'zoom-in' } as object}
        >
          {uri ? (
            <Image
              source={{ uri }}
              contentFit="contain"
              transition={150}
              style={{
                width: '100%',
                height: '100%',
                transform: [{ translateX: view.x }, { translateY: view.y }, { scale: view.scale }],
              }}
            />
          ) : null}
        </View>
        <PhotoViewerChrome index={index} count={uris.length} onClose={onClose} onPrev={() => go(-1)} onNext={() => go(1)} />
      </View>
    </Modal>
  );
}
