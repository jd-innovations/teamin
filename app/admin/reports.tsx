import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import {
  banUser,
  listContentReports,
  listReports,
  deleteGroup,
  removeAnnouncement,
  removeEvent,
  removeGroupFile,
  removeMessage,
  resolveContentReport,
  resolveReport,
  setDirectoryHidden,
  setListingStatus,
  type AdminContentReport,
  type AdminContentTarget,
  type AdminReport,
} from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { REPORT_CATEGORY_LABEL } from '@/lib/reports';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminReports() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listReports);
  const content = useAsync(listContentReports);
  const [showResolved, setShowResolved] = useState(false);

  const visible = (data ?? []).filter((r) => showResolved || r.status === 'open');
  const visibleContent = (content.data ?? []).filter((r) => showResolved || r.status === 'open');

  return (
    <Screen background="secondary">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.space[5] }}>
        <AppText variant="title">Message reports</AppText>
        <Button label={showResolved ? 'Open only' : 'Show resolved'} variant="secondary" size="sm" onPress={() => setShowResolved((v) => !v)} />
      </View>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <AppText color="secondary">No open reports.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visible.map((r) => (
            <ReportRow key={r.reportId} report={r} onChanged={refresh} />
          ))}
        </View>
      )}

      <AppText variant="title" style={{ marginTop: theme.space[8], marginBottom: theme.space[5] }}>
        Member, listing and group reports
      </AppText>
      {content.isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : content.error ? (
        <Card>
          <AppText color="secondary">{content.error}</AppText>
          <Button label="Try again" variant="secondary" onPress={content.refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : visibleContent.length === 0 ? (
        <Card>
          <AppText color="secondary">No open reports.</AppText>
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {visibleContent.map((r) => (
            <ContentReportRow key={r.reportId} report={r} onChanged={content.refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function ReportRow({ report, onChanged }: { report: AdminReport; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const { user } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const open = report.status === 'open';

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
      await onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card style={{ gap: theme.space[4] }}>
      <View style={{ gap: theme.space[1] }}>
        <AppText variant="label" color="secondary">
          {report.reporterName.toUpperCase()} REPORTED · {formatEventDate(report.reportedAt)} · {report.status.toUpperCase()}
        </AppText>
        <AppText variant="bodyStrong">{REPORT_CATEGORY_LABEL[report.category]}</AppText>
        {report.reason !== REPORT_CATEGORY_LABEL[report.category] ? <AppText color="secondary">“{report.reason}”</AppText> : null}
      </View>
      <View style={{ padding: theme.space[4], borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken, gap: theme.space[1] }}>
        <AppText variant="caption" color="tertiary">
          {report.senderName}
          {report.senderBannedAt ? ' (banned)' : ''}
        </AppText>
        <AppText style={report.messageDeletedAt ? { fontStyle: 'italic' } : undefined} color={report.messageDeletedAt ? 'tertiary' : 'primary'}>
          {report.messageDeletedAt ? 'Message removed' : report.messageBody}
        </AppText>
      </View>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {!report.messageDeletedAt ? (
            <Button
              label="Remove message"
              variant="secondary"
              size="sm"
              loading={busy === 'remove'}
              onPress={() =>
                void run('remove', async () => {
                  await removeMessage(report.messageId);
                  await resolveReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          {!report.senderBannedAt ? (
            <Button
              label="Ban sender"
              variant="destructive"
              size="sm"
              loading={busy === 'ban'}
              onPress={() =>
                void run('ban', async () => {
                  await removeMessage(report.messageId);
                  await banUser(report.senderId, `Report: ${report.reason}`);
                  await resolveReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          <Button label="Dismiss" variant="ghost" size="sm" loading={busy === 'dismiss'} onPress={() => void run('dismiss', () => resolveReport(report.reportId, 'dismissed', user.id))} />
        </View>
      ) : null}
    </Card>
  );
}

const TARGET_LABEL: Record<AdminContentTarget, string> = {
  listing: 'A LISTING',
  user: 'A MEMBER',
  group: 'A GROUP',
  event: 'AN EVENT',
  announcement: 'AN ANNOUNCEMENT',
  group_file: 'A GROUP FILE',
};

const OWNER_LABEL: Record<AdminContentTarget, string> = {
  listing: 'Seller: ',
  user: '',
  group: 'Created by ',
  event: 'Created by ',
  announcement: 'Posted by ',
  group_file: 'Uploaded by ',
};

/** What was reported, in a line, or null when it has already been taken down. */
function targetText(r: AdminContentReport): string | null {
  switch (r.targetType) {
    case 'listing':
      return r.listingTitle ? `${r.listingTitle}${r.listingStatus === 'removed' ? ' (removed)' : ''}` : null;
    case 'group':
      return r.targetGroupName;
    case 'event':
      return r.eventTitle;
    case 'announcement':
      return r.announcementExcerpt;
    case 'group_file':
      return r.fileName;
    default:
      return null;
  }
}

/** The take-down action for the reported thing itself, if it's still there. */
function removalFor(r: AdminContentReport): { label: string; action: () => Promise<void> } | null {
  if (r.targetType === 'listing' && r.listingId && r.listingStatus !== 'removed') {
    const id = r.listingId;
    return { label: 'Remove listing', action: () => setListingStatus(id, 'removed') };
  }
  if (r.targetType === 'event' && r.eventId) {
    const id = r.eventId;
    return { label: 'Remove event', action: () => removeEvent(id) };
  }
  if (r.targetType === 'announcement' && r.announcementId) {
    const id = r.announcementId;
    return { label: 'Remove announcement', action: () => removeAnnouncement(id) };
  }
  if (r.targetType === 'group_file' && r.fileId) {
    const id = r.fileId;
    return { label: 'Remove file', action: () => removeGroupFile(id, r.filePath) };
  }
  if (r.targetType === 'group' && r.targetGroupId) {
    const id = r.targetGroupId;
    return { label: 'Delete group', action: () => deleteGroup(id) };
  }
  return null;
}

function ContentReportRow({ report, onChanged }: { report: AdminContentReport; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const { user } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = report.status === 'open';
  const isListing = report.targetType === 'listing';
  const isUser = report.targetType === 'user';
  const text = targetText(report);
  const removal = removalFor(report);
  const inGroup = report.targetType !== 'group' && report.targetGroupName ? ` · in ${report.targetGroupName}` : '';
  const category = REPORT_CATEGORY_LABEL[report.category];

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch {
      setError("That didn't work. Refresh and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card style={{ gap: theme.space[4] }}>
      <View style={{ gap: theme.space[1] }}>
        <AppText variant="label" color="secondary">
          {report.reporterName.toUpperCase()} REPORTED {TARGET_LABEL[report.targetType]} · {formatEventDate(report.reportedAt)} · {report.status.toUpperCase()}
        </AppText>
        <AppText variant="bodyStrong">{category}</AppText>
        {report.reason !== category ? <AppText color="secondary">“{report.reason}”</AppText> : null}
      </View>
      <View style={{ padding: theme.space[4], borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken, gap: theme.space[1] }}>
        {!isUser ? (
          <AppText color={text ? 'primary' : 'tertiary'} style={text ? undefined : { fontStyle: 'italic' }}>
            {text ?? 'Already removed'}
          </AppText>
        ) : null}
        <AppText variant="caption" color="tertiary">
          {OWNER_LABEL[report.targetType]}
          {report.reportedUserName}
          {report.reportedUserBannedAt ? ' (banned)' : ''}
          {inGroup}
        </AppText>
      </View>
      {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {removal ? (
            <Button
              label={removal.label}
              variant="secondary"
              size="sm"
              loading={busy === 'remove'}
              onPress={() =>
                void run('remove', async () => {
                  await removal.action();
                  await resolveContentReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          {isUser && !report.reportedUserBannedAt ? (
            <Button
              label="Hide from directory"
              variant="secondary"
              size="sm"
              loading={busy === 'hide'}
              onPress={() =>
                void run('hide', async () => {
                  // The hidden person sees this reason, so never echo the reporter's words.
                  await setDirectoryHidden(report.reportedUserId, true, 'Reported by members and reviewed by a moderator');
                  await resolveContentReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          {!report.reportedUserBannedAt ? (
            <Button
              label={isListing ? 'Ban seller' : isUser ? 'Ban member' : 'Ban the poster'}
              variant="destructive"
              size="sm"
              loading={busy === 'ban'}
              onPress={() =>
                void run('ban', async () => {
                  await banUser(report.reportedUserId, `Report: ${category}`);
                  await resolveContentReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          <Button
            label="Dismiss"
            variant="ghost"
            size="sm"
            loading={busy === 'dismiss'}
            onPress={() => void run('dismiss', () => resolveContentReport(report.reportId, 'dismissed', user.id))}
          />
        </View>
      ) : null}
    </Card>
  );
}
