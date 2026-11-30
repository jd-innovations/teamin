import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Sign in with Google (docs/password-sign-in-design.md, Google section). On iOS it runs in the system sign-in sheet
 * (ASWebAuthenticationSession via expo-web-browser), never Safari or a web view. That native module ships in builds
 * after 1.0.3; older builds hide the button.
 */
export const googleSignInAvailable = Platform.OS === 'web' || requireOptionalNativeModule('ExpoWebBrowser') !== null;

/** Where Supabase sends the browser back to on iOS. Must be in Auth → URL Configuration → Redirect URLs. */
export const NATIVE_AUTH_REDIRECT = 'teamjoined://auth-callback';

let providerEnabled: Promise<boolean> | null = null;

/** Whether the Google provider is turned on in Supabase Auth (its public settings endpoint), checked once per launch. */
function googleProviderEnabled(): Promise<boolean> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Promise.resolve(false);
  providerEnabled ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => (r.ok ? r.json() : null))
    .then((s: { external?: { google?: boolean } } | null) => s?.external?.google === true)
    .catch(() => {
      providerEnabled = null;
      return false;
    });
  return providerEnabled;
}

/** Show the Google button only where it can work: the module is present and the provider is set up. */
export function useGoogleSignIn(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!googleSignInAvailable) return;
    let active = true;
    void googleProviderEnabled().then((on) => active && setEnabled(on));
    return () => {
      active = false;
    };
  }, []);
  return enabled;
}
