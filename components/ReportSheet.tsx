import React, { useEffect, useState } from 'react';

import { haptics } from '@/lib/haptics';

import { AppText } from './AppText';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

export interface ReportSheetProps {
  visible: boolean;
  /** e.g. "Report message", "Report listing", "Report Dana". */
  title: string;
  /** Optional excerpt of what is being reported. */
  quote?: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

/** Bottom sheet that collects a short reason and files a report. Used for messages, listings and users. */
export function ReportSheet({ visible, title, quote, onClose, onSubmit }: ReportSheetProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason('');
      setDone(false);
      setError(null);
    }
  }, [visible]);

  async function submit() {
    if (reason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(reason.trim());
      haptics.success();
      setDone(true);
    } catch (e) {
      haptics.error();
      // 54000: the 20-reports-an-hour limit (app.assert_report_rate).
      setError(
        (e as { code?: string } | null)?.code === '54000'
          ? "You've sent a lot of reports in the last hour. Try again later."
          : 'Could not send the report. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText variant="heading">{title}</AppText>
      {done ? (
        <>
          <AppText color="secondary">Thanks. A moderator will review it.</AppText>
          <Button label="Done" onPress={onClose} />
        </>
      ) : (
        <>
          {quote ? (
            <AppText variant="bodySmall" color="secondary" numberOfLines={3}>
              “{quote}”
            </AppText>
          ) : null}
          <TextField label="What is wrong?" placeholder="Harassment, spam, scam, inappropriate..." value={reason} onChangeText={setReason} multiline autoFocus />
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
          <Button label="Send report" onPress={() => void submit()} loading={busy} disabled={reason.trim().length < 3} />
          <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
        </>
      )}
    </Sheet>
  );
}
