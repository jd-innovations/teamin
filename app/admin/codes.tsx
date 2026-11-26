import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, DateTimeField, Screen, TextField } from '@/components';
import { createPromoCode, listPromoCodes, setPromoCodeActive, type AdminPromoCode } from '@/lib/admin';
import { formatEventDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';
import { useTheme } from '@/theme';

export default function AdminCodes() {
  const theme = useTheme();
  const { user } = useSession();
  const { data, error, isLoading, refresh } = useAsync(listPromoCodes);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discount, setDiscount] = useState('');
  const [partner, setPartner] = useState('');
  const [description, setDescription] = useState('');
  const [max, setMax] = useState('');
  const [expires, setExpires] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>();

  const normalizedCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const expiresAt = expires.trim() ? new Date(`${expires.trim()}T23:59:59`) : null;
  const errors = {
    code: normalizedCode.length < 4 || normalizedCode.length > 20 ? '4–20 letters or digits.' : undefined,
    title: title.trim().length < 2 ? 'Give it a title.' : undefined,
    discount: discount.trim().length === 0 ? 'What does it give? e.g. 10% off' : undefined,
    max: max.trim() && (!/^\d+$/.test(max.trim()) || Number(max) < 1) ? 'Whole number, or blank for unlimited.' : undefined,
    expires: expires.trim() && (!/^\d{4}-\d{2}-\d{2}$/.test(expires.trim()) || Number.isNaN(expiresAt?.getTime())) ? 'Pick a date, or leave it blank.' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (k: keyof typeof errors) => (submitted ? errors[k] : undefined);

  async function onCreate() {
    setSubmitted(true);
    if (hasErrors) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      await createPromoCode(
        {
          code: normalizedCode,
          title: title.trim(),
          description: description.trim(),
          discountText: discount.trim(),
          partnerName: partner.trim(),
          maxRedemptions: max.trim() ? Number(max) : null,
          expiresAt: expiresAt ? expiresAt.toISOString() : null,
        },
        user.id,
      );
      setCode('');
      setTitle('');
      setDiscount('');
      setPartner('');
      setDescription('');
      setMax('');
      setExpires('');
      setSubmitted(false);
      await refresh();
    } catch (e) {
      setSaveError(e instanceof Error && e.message.includes('duplicate') ? 'That code already exists.' : 'Could not create the code.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[5] }}>
        Promo codes
      </AppText>

      <SectionTitle>Issue a code</SectionTitle>
      <Card style={{ gap: theme.space[4], marginBottom: theme.space[7] }}>
        <View style={{ flexDirection: 'row', gap: theme.space[4] }}>
          <TextField label="Code" placeholder="SPRING20" value={code} onChangeText={(t) => setCode(t.toUpperCase())} error={show('code')} autoCapitalize="characters" style={{ flex: 1 }} />
          <TextField label="Discount" placeholder="20% off" value={discount} onChangeText={setDiscount} error={show('discount')} style={{ flex: 1 }} />
        </View>
        <TextField label="Title" placeholder="Spring gear sale" value={title} onChangeText={setTitle} error={show('title')} />
        <TextField label="Partner" placeholder="Optional: store or sponsor" value={partner} onChangeText={setPartner} />
        <TextField label="Description" placeholder="Optional: how and where to use it" value={description} onChangeText={setDescription} multiline />
        <View style={{ flexDirection: 'row', gap: theme.space[4] }}>
          <TextField label="Max redemptions" placeholder="Unlimited" value={max} onChangeText={setMax} error={show('max')} keyboardType="number-pad" style={{ flex: 1 }} />
          <DateTimeField label="Expires" mode="date" hint="Optional" value={expires} onChange={setExpires} error={show('expires')} style={{ flex: 1 }} />
        </View>
        {saveError ? <AppText variant="bodySmall">{saveError}</AppText> : null}
        <Button label="Create code" onPress={() => void onCreate()} loading={saving} />
      </Card>

      <SectionTitle>All codes</SectionTitle>
      {isLoading ? (
        <ActivityIndicator color={theme.color.icon.secondary} />
      ) : error ? (
        <Card>
          <AppText color="secondary">{error}</AppText>
          <Button label="Try again" variant="secondary" onPress={refresh} style={{ marginTop: theme.space[4] }} />
        </Card>
      ) : (
        <View style={{ gap: theme.space[3] }}>
          {(data ?? []).map((c) => (
            <CodeRow key={c.id} code={c} onChanged={refresh} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function CodeRow({ code, onChanged }: { code: AdminPromoCode; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const expired = code.expiresAt !== null && new Date(code.expiresAt).getTime() < Date.now();
  const usage = code.maxRedemptions !== null ? `${code.redemptionCount}/${code.maxRedemptions}` : String(code.redemptionCount);

  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <AppText variant="bodyStrong">{code.code}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {code.discountText}
          </AppText>
          {!code.active ? (
            <AppText variant="caption" color="tertiary">
              INACTIVE
            </AppText>
          ) : expired ? (
            <AppText variant="caption" color="tertiary">
              EXPIRED
            </AppText>
          ) : null}
        </View>
        <AppText variant="bodySmall">{code.title}{code.partnerName ? ` · ${code.partnerName}` : ''}</AppText>
        <AppText variant="caption" color="tertiary">
          {usage} redeemed{code.expiresAt ? ` · expires ${formatEventDate(code.expiresAt)}` : ''}
        </AppText>
      </View>
      <Button
        label={code.active ? 'Deactivate' : 'Activate'}
        variant="secondary"
        size="sm"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await setPromoCodeActive(code.id, !code.active);
            await onChanged();
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[3] }}>
      {children.toUpperCase()}
    </AppText>
  );
}
