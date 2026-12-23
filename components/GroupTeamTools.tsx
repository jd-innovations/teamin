import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View, type LayoutRectangle } from 'react-native';

import { formatEventDate } from '@/lib/format';
import type { GroupMember } from '@/lib/groups';
import { haptics } from '@/lib/haptics';
import { canPickDocuments, pickGroupFile } from '@/lib/pickFile';
import { formatRecord, resultLabel, seasonRecord } from '@/lib/recurrence';
import { useSafety } from '@/lib/safety';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  ANNOUNCEMENT_MAX,
  deleteAnnouncement,
  deleteGroupFile,
  fileDisplayName,
  fileUploadErrorText,
  formatBytes,
  groupFileUrl,
  groupPhotoUrl,
  isPhotoFile,
  loadAnnouncementReactions,
  loadAnnouncements,
  loadGameResults,
  loadGroupFiles,
  postAnnouncement,
  setAnnouncementReaction,
  teamToolsErrorText,
  uploadGroupFile,
  type Announcement,
  type AnnouncementReaction,
  type GameResultRow,
  type GroupFile,
} from '@/lib/teamTools';
import { useTheme } from '@/theme';

import { ActionMenu } from './ActionMenu';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { PhotoViewer } from './PhotoViewer';
import { ReactionChips, ReactionsWhoSheet } from './ReactionChips';
import { ReactionMenu, type ReactionMenuAction } from './ReactionMenu';
import { ReportSheet } from './ReportSheet';
import { Sheet } from './Sheet';
import { TextField } from './TextField';
import { Toggle } from './Toggle';

function SectionTitle({ children }: { children: string }) {
  return (
    <AppText variant="label" color="secondary">
      {children.toUpperCase()}
    </AppText>
  );
}

const nameOf = (members: GroupMember[], userId: string) => members.find((m) => m.userId === userId)?.displayName ?? 'A manager';

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatEventDate(iso);
}

// Announcements ------------------------------------------------------------------------------------

/** The newest announcement pinned on the group screen; managers post and remove them. */
export function GroupAnnouncements({
  groupId,
  myId,
  members,
  canPost,
  startComposing = false,
}: {
  groupId: string;
  myId: string;
  members: GroupMember[];
  canPost: boolean;
  /** Open the composer when the screen opens (the Home "Announce" shortcut). */
  startComposing?: boolean;
}) {
  const theme = useTheme();
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [reactions, setReactions] = useState<AnnouncementReaction[]>([]);
  // Long-press menu on the pinned announcement (emoji bar + Report / Remove), and the "who reacted" sheet.
  const cardRef = useRef<View>(null);
  const [menuAnchor, setMenuAnchor] = useState<LayoutRectangle | null>(null);
  const [whoFor, setWhoFor] = useState<string | null>(null);
  const [composing, setComposing] = useState(startComposing && canPost);
  const [showAll, setShowAll] = useState(false);
  // Members who can't post can report an announcement; managers remove them instead.
  const [reporting, setReporting] = useState<Announcement | null>(null);
  const { report } = useSafety();
  const canReport = !canPost && isSupabaseConfigured;
  const [body, setBody] = useState('');
  const [emailAll, setEmailAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await loadAnnouncements(groupId);
      setItems(list);
      setReactions(await loadAnnouncementReactions(list.map((a) => a.id)).catch(() => []));
    } catch {
      setItems([]);
    }
  }, [groupId]);

  async function toggleReaction(announcementId: string, emoji: string) {
    haptics.tap();
    const mine = (r: AnnouncementReaction) => r.announcementId === announcementId && r.userId === myId && r.emoji === emoji;
    const add = !reactions.some(mine);
    // Optimistic; put it back if the server refuses.
    setReactions((prev) => (add ? [...prev, { announcementId, userId: myId, emoji }] : prev.filter((r) => !mine(r))));
    try {
      await setAnnouncementReaction(announcementId, myId, emoji, add);
    } catch (e) {
      setReactions((prev) => (add ? prev.filter((r) => !mine(r)) : [...prev, { announcementId, userId: myId, emoji }]));
      setError(teamToolsErrorText(e));
    }
  }

  function openMenu() {
    haptics.press();
    cardRef.current?.measureInWindow((x, y, width, height) => setMenuAnchor({ x, y, width, height }));
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function post() {
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await postAnnouncement(groupId, myId, body, emailAll);
      haptics.success();
      setBody('');
      setEmailAll(false);
      setComposing(false);
      await load();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteAnnouncement(id);
      haptics.success();
      await load();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    }
  }

  function announcementHead(a: Announcement) {
    return (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <Ionicons name="megaphone-outline" size={theme.space[5]} color={theme.color.icon.secondary} />
          <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
            {`${nameOf(members, a.authorId)} · ${timeAgo(a.createdAt)}`}
          </AppText>
        </View>
        <AppText>{a.body}</AppText>
      </>
    );
  }

  function menuActions(a: Announcement): ReactionMenuAction[] {
    const list: ReactionMenuAction[] = [];
    if (canReport && a.authorId !== myId) list.push({ key: 'report', label: 'Report', destructive: true });
    if (canPost) list.push({ key: 'remove', label: 'Remove', destructive: true });
    return list;
  }

  if (items === null) return null;
  if (items.length === 0 && !canPost) return null;
  const latest = items[0];

  return (
    <View style={{ gap: theme.space[3] }}>
      <SectionTitle>Announcements</SectionTitle>
      {latest ? (
        <View ref={cardRef} collapsable={false}>
          <Card style={{ gap: theme.space[2], borderLeftWidth: theme.borderWidth.thick, borderLeftColor: theme.color.border.strong }}>
            <Pressable
              onLongPress={openMenu}
              delayLongPress={300}
              accessibilityHint="Long press to react"
              accessibilityActions={[{ name: 'longpress', label: 'React' }]}
              onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && openMenu()}
              style={{ gap: theme.space[2] }}
            >
              {announcementHead(latest)}
            </Pressable>
            <ReactionChips
              reactions={reactions.filter((r) => r.announcementId === latest.id)}
              myId={myId}
              onToggle={(emoji) => void toggleReaction(latest.id, emoji)}
              onAdd={openMenu}
              onShowWho={() => setWhoFor(latest.id)}
            />
            {canReport && latest.authorId !== myId ? (
              <Button label="Report" variant="ghost" size="sm" onPress={() => setReporting(latest)} />
            ) : null}
            {items.length > 1 ? (
              <Button label={`See all ${items.length}`} variant="ghost" size="sm" onPress={() => setShowAll(true)} />
            ) : null}
          </Card>
        </View>
      ) : (
        <Card>
          <AppText color="secondary">Post updates everyone should see. Members get a notification even if they muted the chat.</AppText>
        </Card>
      )}
      {canPost ? <Button label="Post announcement" variant="secondary" size="sm" onPress={() => setComposing(true)} /> : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}

      <Sheet visible={composing} onClose={() => setComposing(false)}>
        <AppText variant="heading">Announcement</AppText>
        <TextField
          label="Message"
          placeholder="Practice moved to Field 2 this week."
          hint={`Everyone in the group gets a notification. ${body.length}/${ANNOUNCEMENT_MAX}`}
          value={body}
          onChangeText={setBody}
          maxLength={ANNOUNCEMENT_MAX}
          multiline
        />
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: emailAll }}
          accessibilityLabel="Email everyone"
          accessibilityHint="Also sends this announcement by email to every member who allows email"
          onPress={() => {
            haptics.selection();
            setEmailAll((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], minHeight: theme.layout.minTouchTarget }}
        >
          <Ionicons name={emailAll ? 'mail' : 'mail-outline'} size={theme.space[6]} color={theme.color.icon.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Email everyone</AppText>
            <AppText variant="bodySmall" color="secondary">
              Also sends it by email to every member who allows email, even if they get push. Up to 3 a day. Email addresses stay private.
            </AppText>
          </View>
          <Toggle on={emailAll} />
        </Pressable>
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
        <Button label={emailAll ? 'Post and email' : 'Post'} onPress={() => void post()} loading={busy} disabled={!body.trim()} />
        <Button label="Cancel" variant="ghost" onPress={() => setComposing(false)} disabled={busy} />
      </Sheet>

      <Sheet visible={showAll} onClose={() => setShowAll(false)}>
        <AppText variant="heading">Announcements</AppText>
        {items.map((a) => (
          <View key={a.id} style={{ gap: theme.space[1], paddingBottom: theme.space[3], borderBottomWidth: theme.borderWidth.thin, borderBottomColor: theme.color.border.subtle }}>
            <AppText variant="caption" color="secondary">{`${nameOf(members, a.authorId)} · ${timeAgo(a.createdAt)}`}</AppText>
            <AppText>{a.body}</AppText>
            <ReactionChips
              reactions={reactions.filter((r) => r.announcementId === a.id)}
              myId={myId}
              onToggle={(emoji) => void toggleReaction(a.id, emoji)}
            />
            {canPost ? <Button label="Remove" variant="ghost" size="sm" onPress={() => void remove(a.id)} /> : null}
            {canReport && a.authorId !== myId ? (
              <Button
                label="Report"
                variant="ghost"
                size="sm"
                onPress={() => {
                  setShowAll(false);
                  setReporting(a);
                }}
              />
            ) : null}
          </View>
        ))}
        <Button label="Close" variant="ghost" onPress={() => setShowAll(false)} />
      </Sheet>

      {latest ? (
        <ReactionMenu
          visible={menuAnchor !== null}
          anchor={menuAnchor}
          align="left"
          preview={
            <Card style={{ gap: theme.space[2], borderLeftWidth: theme.borderWidth.thick, borderLeftColor: theme.color.border.strong }}>
              {announcementHead(latest)}
              <ReactionChips reactions={reactions.filter((r) => r.announcementId === latest.id)} myId={myId} onToggle={() => undefined} />
            </Card>
          }
          selected={reactions.filter((r) => r.announcementId === latest.id && r.userId === myId).map((r) => r.emoji)}
          actions={menuActions(latest)}
          onReact={(emoji) => {
            setMenuAnchor(null);
            void toggleReaction(latest.id, emoji);
          }}
          onAction={(key) => {
            setMenuAnchor(null);
            if (key === 'report') setReporting(latest);
            if (key === 'remove') void remove(latest.id);
          }}
          onClose={() => setMenuAnchor(null)}
        />
      ) : null}
      <ReactionsWhoSheet
        visible={whoFor !== null}
        reactions={reactions.filter((r) => r.announcementId === whoFor)}
        myId={myId}
        nameOf={(id) => nameOf(members, id)}
        avatarOf={(id) => members.find((m) => m.userId === id)?.avatarUrl ?? null}
        onClose={() => setWhoFor(null)}
      />

      <ReportSheet
        visible={reporting !== null}
        title="Report announcement"
        target="announcement"
        quote={reporting?.body}
        onClose={() => setReporting(null)}
        onSubmit={(input) => report({ type: 'announcement', id: reporting!.id }, input)}
      />
    </View>
  );
}

// Season record ------------------------------------------------------------------------------------

/** Win-loss record from games with a score, plus the last few results. */
export function GroupRecord({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const router = useRouter();
  const [results, setResults] = useState<GameResultRow[] | null>(null);

  useEffect(() => {
    let active = true;
    loadGameResults(groupId)
      .then((r) => active && setResults(r))
      .catch(() => active && setResults([]));
    return () => {
      active = false;
    };
  }, [groupId]);

  if (!results || results.length === 0) return null;
  const record = seasonRecord(results);

  return (
    <View style={{ gap: theme.space[3] }}>
      <SectionTitle>Season record</SectionTitle>
      <Card padded={false}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[3], padding: theme.space[5] }}>
          <AppText variant="display">{formatRecord(record)}</AppText>
          <AppText color="secondary">{record.ties > 0 ? 'W-L-T' : 'W-L'}</AppText>
        </View>
        {results.slice(0, 3).map((r) => (
          <Pressable
            key={r.eventId}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/events/[id]', params: { id: r.eventId } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[4],
              paddingHorizontal: theme.space[5],
              paddingVertical: theme.space[3],
              borderTopWidth: theme.borderWidth.thin,
              borderTopColor: theme.color.border.subtle,
              backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
            })}
          >
            <AppText variant="bodyStrong" style={{ minWidth: theme.space[6] }}>
              {resultLabel(r)}
            </AppText>
            <View style={{ flex: 1 }}>
              <AppText>{r.opponent ? `vs. ${r.opponent}` : r.title}</AppText>
              <AppText variant="caption" color="secondary">
                {formatEventDate(r.startsAt)}
              </AppText>
            </View>
            <AppText variant="bodyStrong">{`${r.scoreUs}–${r.scoreThem}`}</AppText>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

// Files --------------------------------------------------------------------------------------------

/**
 * Waivers, rosters, handbooks. Members open files; managers add and remove them. Photos open in the app's viewer, PDFs
 * in the browser; the viewer can't save a photo, so its menu keeps Open in browser.
 */
export function GroupFiles({ groupId, myId, canEdit }: { groupId: string; myId: string; canEdit: boolean }) {
  const theme = useTheme();
  const [files, setFiles] = useState<GroupFile[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<GroupFile | null>(null);
  // Managers remove files; other members can report one.
  const [reporting, setReporting] = useState<GroupFile | null>(null);
  const { report } = useSafety();
  const hasMenu = canEdit || isSupabaseConfigured;
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFiles(await loadGroupFiles(groupId));
    } catch {
      setFiles([]);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    setError(null);
    const picked = await pickGroupFile();
    if (!picked) return;
    setUploading(true);
    try {
      await uploadGroupFile(groupId, myId, picked.uri, fileDisplayName(picked.name, 'Document'));
      haptics.success();
      await load();
    } catch (e) {
      haptics.error();
      setError(fileUploadErrorText(e));
    } finally {
      setUploading(false);
    }
  }

  async function open(file: GroupFile, inBrowser = !isPhotoFile(file)) {
    if (opening) return;
    setOpening(file.id);
    setError(null);
    try {
      if (inBrowser) {
        await Linking.openURL(await groupFileUrl(file));
      } else {
        // Load it first, with the spinner on the row, so the viewer never opens on an empty screen.
        const url = await groupPhotoUrl(file);
        if (!(await Image.prefetch(url))) throw new Error('photo_load_failed');
        setPhoto(url);
      }
    } catch {
      setError('Could not open the file. Try again.');
    } finally {
      setOpening(null);
    }
  }

  async function remove(file: GroupFile) {
    try {
      await deleteGroupFile(file);
      haptics.success();
      await load();
    } catch (e) {
      haptics.error();
      setError(teamToolsErrorText(e));
    }
  }

  if (files === null) return null;
  if (files.length === 0 && !canEdit) return null;

  return (
    <View style={{ gap: theme.space[3] }}>
      <SectionTitle>{`Files${files.length ? ` · ${files.length}` : ''}`}</SectionTitle>
      <Card padded={false}>
        {files.length === 0 ? (
          <AppText color="secondary" style={{ padding: theme.space[5] }}>
            {canPickDocuments ? 'Share waivers, rosters and handbooks (PDF or image, up to 10 MB).' : 'Share rosters and flyers as images. PDFs arrive with the next app update.'}
          </AppText>
        ) : (
          files.map((f, i) => (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              accessibilityLabel={`${f.name}, ${formatBytes(f.sizeBytes)}. Open`}
              onPress={() => void open(f)}
              onLongPress={hasMenu ? () => setMenuFor(f) : undefined}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[4],
                paddingHorizontal: theme.space[5],
                paddingVertical: theme.space[4],
                borderBottomWidth: i < files.length - 1 ? theme.borderWidth.thin : 0,
                borderBottomColor: theme.color.border.subtle,
                backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
              })}
            >
              <Ionicons name={f.contentType === 'application/pdf' ? 'document-text-outline' : 'image-outline'} size={theme.space[6]} color={theme.color.icon.secondary} />
              <View style={{ flex: 1 }}>
                <AppText>{f.name}</AppText>
                <AppText variant="caption" color="secondary">
                  {`${formatBytes(f.sizeBytes)} · ${formatEventDate(f.createdAt)}`}
                </AppText>
              </View>
              {opening === f.id ? <ActivityIndicator color={theme.color.icon.secondary} /> : null}
              {hasMenu ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${f.name}`} hitSlop={theme.space[2]} onPress={() => setMenuFor(f)}>
                  <Ionicons name="ellipsis-horizontal" size={theme.space[5]} color={theme.color.icon.secondary} />
                </Pressable>
              ) : null}
            </Pressable>
          ))
        )}
      </Card>
      {canEdit ? <Button label={uploading ? 'Uploading…' : 'Add file'} variant="secondary" size="sm" loading={uploading} onPress={() => void add()} /> : null}
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}

      <ActionMenu
        visible={menuFor !== null}
        title={menuFor?.name}
        options={
          menuFor
            ? [
                ...(isPhotoFile(menuFor) ? [{ label: 'Open in browser', onPress: () => void open(menuFor, true) }] : []),
                canEdit
                  ? { label: 'Remove file', destructive: true, onPress: () => void remove(menuFor) }
                  : { label: 'Report file', destructive: true, onPress: () => setReporting(menuFor) },
              ]
            : []
        }
        onClose={() => setMenuFor(null)}
      />
      <PhotoViewer visible={photo !== null} uris={photo ? [photo] : []} onClose={() => setPhoto(null)} />
      <ReportSheet
        visible={reporting !== null}
        title="Report file"
        target="group_file"
        quote={reporting?.name}
        onClose={() => setReporting(null)}
        onSubmit={(input) => report({ type: 'group_file', id: reporting!.id }, input)}
      />
    </View>
  );
}
