import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { AppText, Button, Card, Screen, SetPasswordFlow } from '@/components';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

/**
 * Me → Password: set or change the account's password with a code sent to its own email
 * (docs/password-sign-in-design.md). Saving signs out the account's other devices.
 */
export default function PasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const [done, setDone] = useState(false);

  return (
    <Screen background="secondary">
      <Card style={{ gap: theme.space[4] }}>
        {done ? (
          <>
            <AppText variant="bodyStrong">Password saved</AppText>
            <AppText color="secondary">{`You can now sign in with ${user.email} and this password. Your other devices were signed out.`}</AppText>
            <Button label="Done" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <AppText color="secondary">
              {`Set a password to sign in with ${user.email}. Email codes and Sign in with Apple keep working. We'll email a code to confirm it's you, and your other devices will be signed out.`}
            </AppText>
            <SetPasswordFlow fixedEmail={user.email} submitLabel="Save password" onDone={() => setDone(true)} />
          </>
        )}
      </Card>
    </Screen>
  );
}
