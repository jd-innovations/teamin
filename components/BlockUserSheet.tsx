import React, { useEffect, useState } from 'react';

import { AppText } from './AppText';
import { Button } from './Button';
import { Sheet } from './Sheet';

export interface BlockUserSheetProps {
  /** Person to block; null hides the sheet. */
  name: string | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

/** Confirmation step before blocking someone, explaining what blocking does. */
export function BlockUserSheet({ name, onClose, onConfirm }: BlockUserSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (name) setError(null);
  }, [name]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch {
      setError('Could not block. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={name !== null} onClose={onClose}>
      <AppText variant="heading">Block {name}?</AppText>
      <AppText color="secondary">
        You won't see their messages or listings, and neither of you can send direct messages to the other. They won't be told.
        You can unblock them from Privacy & Safety.
      </AppText>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      <Button label="Block" variant="destructive" onPress={() => void confirm()} loading={busy} />
      <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} />
    </Sheet>
  );
}
