import React, { useEffect, useState } from 'react';

import { haptics } from '@/lib/haptics';
import { moderationErrorText } from '@/lib/moderation';
import {
  REPORT_CATEGORY_LABEL,
  REPORT_DETAILS_MAX,
  reportCategoriesFor,
  type ReportCategory,
  type ReportInput,
  type ReportTargetType,
} from '@/lib/reports';

import { AppText } from './AppText';
import { Button } from './Button';
import { ChipGrid } from './ChipGrid';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

export interface ReportSheetProps {
  visible: boolean;
  /** e.g. "Report message", "Report listing", "Report Dana". */
  title: string;
  /** What is being reported: picks the categories offered. */
  target: ReportTargetType;
  /** Optional excerpt of what is being reported. */
  quote?: string;
  onClose: () => void;
  onSubmit: (input: ReportInput) => Promise<void>;
}

/**
 * Bottom sheet that files a report: a required category, then optional details
 * (docs/moderation-design.md, section 4). Used for messages, members, listings and group content.
 */
export function ReportSheet({ visible, title, target, quote, onClose, onSubmit }: ReportSheetProps) {
  const [category, setCategory] = useState<ReportCategory | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setCategory('');
      setDetails('');
      setDone(false);
      setError(null);
    }
  }, [visible]);

  async function submit() {
    if (!category) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ category, details });
      haptics.success();
      setDone(true);
    } catch (e) {
      haptics.error();
      // 54000: the 20-reports-an-hour limit (app.assert_report_rate). P0002: no longer there.
      const code = (e as { code?: string } | null)?.code;
      setError(
        code === '54000'
          ? "You've sent a lot of reports in the last hour. Try again later."
          : code === 'P0002'
            ? 'This was removed or is no longer available.'
            : (moderationErrorText(e) ?? 'Could not send the report. Try again.'),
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
          <AppText color="secondary">
            Thanks for letting us know. A moderator will review it within 24 hours, and we'll tell you once it has been reviewed.
          </AppText>
          <Button label="Done" onPress={onClose} />
        </>
      ) : (
        <>
          {quote ? (
            <AppText variant="bodySmall" color="secondary" numberOfLines={3}>
              “{quote}”
            </AppText>
          ) : null}
          <AppText variant="label" color="secondary">
            WHAT'S WRONG?
          </AppText>
          <ChipGrid
            options={reportCategoriesFor(target).map((c) => ({ value: c, label: REPORT_CATEGORY_LABEL[c] }))}
            value={category}
            onChange={(v) => setCategory(v as ReportCategory)}
          />
          <TextField
            label="Details (optional)"
            placeholder="Anything that helps a moderator understand"
            value={details}
            onChangeText={setDetails}
            maxLength={REPORT_DETAILS_MAX}
            multiline
          />
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
          <Button label="Send report" onPress={() => void submit()} loading={busy} disabled={!category} />
          <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
        </>
      )}
    </Sheet>
  );
}
