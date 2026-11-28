import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components';
import { getSetting, setSetting } from '@/lib/admin';
import { haptics } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

/**
 * Security (docs/admin-foundation-design.md): your two-step sign-in, and the database switch that
 * makes it required for every admin and moderator action. Only admins change the switch.
 */
export default function AdminSecurity() {
  const theme = useTheme();
  const { user } = useSession();
  const isAdmin = user.role === 'admin';
  const required = useAsync(() => getSetting<boolean>('admin_mfa_required'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setRequired(value: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setSetting('admin_mfa_required', value, user.id);
      haptics.success();
      await required.refresh();
    } catch {
      haptics.error();
      setError("Couldn't change the setting. Refresh the page and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[5] }}>
        Security
      </AppText>

      <Card style={{ gap: theme.space[3], marginBottom: theme.space[5] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <Ionicons name="checkmark-circle" size={theme.space[6]} color={theme.color.icon.primary} />
          <AppText variant="heading">Your two-step sign-in is on</AppText>
        </View>
        <AppText color="secondary">
          You signed in to the dashboard with a code from your authenticator app. The dashboard asks again after 30 minutes without
          activity.
        </AppText>
        <AppText variant="bodySmall" color="tertiary">
          Lost your phone? Another admin, or the project owner in Supabase (Authentication → Users → your account → remove the MFA
          factor), can reset it. You then set it up again on your next visit.
        </AppText>
      </Card>

      <Card style={{ gap: theme.space[3] }}>
        <AppText variant="heading">Require two-step sign-in for all staff</AppText>
        <AppText color="secondary">
          When on, the database refuses every admin and moderator action from a session that hasn't entered a code, even outside this
          dashboard. Turn it on once every admin and moderator has set up an authenticator app.
        </AppText>
        {required.isLoading ? (
          <ActivityIndicator color={theme.color.icon.secondary} />
        ) : (
          <>
            <AppText variant="bodyStrong">{required.data ? 'Required: on' : 'Required: off'}</AppText>
            {isAdmin ? (
              <Button
                label={required.data ? 'Turn off the requirement' : 'Turn on the requirement'}
                variant={required.data ? 'secondary' : 'primary'}
                onPress={() => void setRequired(!required.data)}
                loading={busy}
              />
            ) : (
              <AppText variant="bodySmall" color="tertiary">
                Only admins can change this.
              </AppText>
            )}
          </>
        )}
        {error ? <AppText variant="bodySmall">{error}</AppText> : null}
      </Card>
    </Screen>
  );
}
