import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { banUser, listReports, removeMessage, resolveReport, type AdminReport } from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminReports() {
  const theme = useTheme();
  const { data, error, isLoading, refresh } = useAsync(listReports);
  const [showResolved, setShowResolved] = useState(false);

  const visible = (data ?? []).filter((r) => showResolved || r.status === 'open');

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
