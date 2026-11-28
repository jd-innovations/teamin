import React from 'react';
import { View } from 'react-native';

import { COMMUNITY_GUIDELINES, TERMS_OF_USE, type TermsSection } from '@/lib/terms';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';

/**
 * The full Community Guidelines and Terms of Use (lib/terms.ts). Shared by the public /terms page and
 * the accept screen, which shows it inline so nobody has to leave the screen to read it.
 */
export function TermsText() {
  const theme = useTheme();
  return (
    <>
      <SectionTitle>Community Guidelines</SectionTitle>
      <Card style={{ gap: theme.space[5], marginBottom: theme.space[7] }}>
        {COMMUNITY_GUIDELINES.map((s) => (
          <Section key={s.title} section={s} />
        ))}
      </Card>

      <SectionTitle>Terms of Use</SectionTitle>
      <Card style={{ gap: theme.space[5], marginBottom: theme.space[6] }}>
        {TERMS_OF_USE.map((s) => (
          <Section key={s.title} section={s} />
        ))}
      </Card>
    </>
  );
}

/** A list of policy sections in one card (used by the Privacy Policy page). */
export function PolicySections({ sections }: { sections: TermsSection[] }) {
  const theme = useTheme();
  return (
    <Card style={{ gap: theme.space[5], marginBottom: theme.space[6] }}>
      {sections.map((s) => (
        <Section key={s.title} section={s} />
      ))}
    </Card>
  );
}

function Section({ section }: { section: TermsSection }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <AppText variant="bodyStrong" accessibilityRole="header">
        {section.title}
      </AppText>
      {section.paragraphs?.map((p) => (
        <AppText key={p} color="secondary">
          {p}
        </AppText>
      ))}
      {section.bullets?.map((b) => (
        <View key={b} style={{ flexDirection: 'row', gap: theme.space[2] }}>
          <AppText color="secondary">•</AppText>
          <AppText color="secondary" style={{ flex: 1 }}>
            {b}
          </AppText>
        </View>
      ))}
    </View>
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
