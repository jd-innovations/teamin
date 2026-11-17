import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import {
  banUser,
  listContentReports,
  listReports,
  removeMessage,
  resolveContentReport,
  resolveReport,
  setDirectoryHidden,
  setListingStatus,
  type AdminContentReport,
  type AdminReport,
} from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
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
        Listing and user reports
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
        <AppText variant="bodyStrong">“{report.reason}”</AppText>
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

function ContentReportRow({ report, onChanged }: { report: AdminContentReport; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const { user } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const open = report.status === 'open';
  const isListing = report.targetType === 'listing';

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
          {report.reporterName.toUpperCase()} REPORTED {isListing ? 'A LISTING' : 'A USER'} · {formatEventDate(report.reportedAt)} · {report.status.toUpperCase()}
        </AppText>
        <AppText variant="bodyStrong">“{report.reason}”</AppText>
      </View>
      <View style={{ padding: theme.space[4], borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken, gap: theme.space[1] }}>
        {isListing ? (
          <AppText>
            {report.listingTitle ?? 'Listing'}
            {report.listingStatus === 'removed' ? ' (removed)' : ''}
          </AppText>
        ) : null}
        <AppText variant="caption" color="tertiary">
          {isListing ? 'Seller: ' : ''}
          {report.reportedUserName}
          {report.reportedUserBannedAt ? ' (banned)' : ''}
        </AppText>
      </View>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {isListing && report.listingId && report.listingStatus !== 'removed' ? (
            <Button
              label="Remove listing"
              variant="secondary"
              size="sm"
              loading={busy === 'remove'}
              onPress={() =>
                void run('remove', async () => {
                  await setListingStatus(report.listingId!, 'removed');
                  await resolveContentReport(report.reportId, 'actioned', user.id);
                })
              }
            />
          ) : null}
          {!isListing && !report.reportedUserBannedAt ? (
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
              label={isListing ? 'Ban seller' : 'Ban user'}
              variant="destructive"
              size="sm"
              loading={busy === 'ban'}
              onPress={() =>
                void run('ban', async () => {
                  await banUser(report.reportedUserId, `Report: ${report.reason}`);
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
