import { useEffect, useState } from 'react';

import { onPendingInvite, parseInviteCode, peekPendingInvite } from '@/lib/invite';
import { supabase } from '@/lib/supabase';

/**
 * Team preview for an invite link (docs/invite-preview-design.md, flow plan Batch D): name, sport, cover photo and
 * whether the team approves members, from the public `invite-preview` edge function. Works signed out. The function
 * returns nothing for an unknown code and limits lookups per visitor and overall.
 */
export type InvitePreview =
  | { status: 'found'; name: string; sport: string; coverUrl: string | null; approveMembers: boolean }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export async function fetchInvitePreview(code: string): Promise<InvitePreview> {
  const clean = parseInviteCode(code);
  if (!clean) return { status: 'not_found' };
  if (!supabase) return { status: 'unavailable' };
  try {
    const { data, error } = await supabase.functions.invoke('invite-preview', { body: { code: clean } });
    if (error || !data) return { status: 'unavailable' };
    const d = data as { status?: string; name?: unknown; sport?: unknown; coverUrl?: unknown; approveMembers?: unknown };
    if (d.status === 'found' && typeof d.name === 'string') {
      return {
        status: 'found',
        name: d.name,
        sport: typeof d.sport === 'string' ? d.sport : '',
        coverUrl: typeof d.coverUrl === 'string' ? d.coverUrl : null,
        approveMembers: d.approveMembers === true,
      };
    }
    return d.status === 'not_found' ? { status: 'not_found' } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

/** The preview for a code, or null while loading / without a code. */
export function useInvitePreview(code: string | null): InvitePreview | null {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  useEffect(() => {
    setPreview(null);
    if (!code) return;
    let live = true;
    void fetchInvitePreview(code).then((p) => {
      if (live) setPreview(p);
    });
    return () => {
      live = false;
    };
  }, [code]);
  return preview;
}

/** The invite code kept while signed out, updated when the root layout saves it. */
export function usePendingInviteCode(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void peekPendingInvite().then((c) => {
      if (live) setCode(c);
    });
    const off = onPendingInvite((c) => setCode(c));
    return () => {
      live = false;
      off();
    };
  }, []);
  return code;
}
