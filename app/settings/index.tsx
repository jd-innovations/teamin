import { Redirect } from 'expo-router';
import React from 'react';

/**
 * Every header "Settings" icon across the app still links here, so this
 * route stays registered rather than deleting it — but the actual content
 * now lives on the Me tab, which folds in profile, wallet, and settings
 * together. Redirect rather than duplicate.
 */
export default function SettingsRedirect() {
  return <Redirect href="/me" />;
}
