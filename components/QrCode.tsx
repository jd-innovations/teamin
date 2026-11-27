import qrcode from 'qrcode-generator';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

export interface QrCodeProps {
  value: string;
  /** Largest width/height available; the code snaps to whole pixels per module within it. */
  size: number;
  accessibilityLabel?: string;
}

const QUIET_ZONE = 4; // modules of light margin the QR spec asks for

/**
 * QR code drawn with plain Views (pure JS, so no native module or new build): each dark run in
 * a row is one View. Always dark on light (`color.qr`), even in dark mode, so cameras read it.
 */
export function QrCode({ value, size, accessibilityLabel }: QrCodeProps) {
  const theme = useTheme();

  const rows = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    return Array.from({ length: count }, (_, r) => {
      const runs: { start: number; length: number }[] = [];
      let c = 0;
      while (c < count) {
        if (!qr.isDark(r, c)) {
          c += 1;
          continue;
        }
        const start = c;
        while (c < count && qr.isDark(r, c)) c += 1;
        runs.push({ start, length: c - start });
      }
      return runs;
    });
  }, [value]);

  const total = rows.length + QUIET_ZONE * 2;
  const cell = Math.max(1, Math.floor(size / total));
  const side = cell * total;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'QR code'}
      style={{ width: side, height: side, backgroundColor: theme.color.qr.background, padding: cell * QUIET_ZONE }}
    >
      {rows.map((runs, r) => (
        <View key={r} style={{ height: cell }}>
          {runs.map((run) => (
            <View
              key={run.start}
              style={{ position: 'absolute', left: run.start * cell, width: run.length * cell, height: cell, backgroundColor: theme.color.qr.foreground }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
