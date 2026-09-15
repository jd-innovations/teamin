import React from 'react';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { Screen } from './Screen';

export interface PlaceholderScreenProps {
  title: string;
  /** One line on what this area will do, so the shell reads as a product, not a blank. */
  summary: string;
  /** Which implementation-plan phase builds it out. */
  phase: string;
}

/** Stand-in body for areas whose real UI arrives in a later phase. */
export function PlaceholderScreen({ title, summary, phase }: PlaceholderScreenProps) {
  const theme = useTheme();

  return (
    <Screen background="secondary">
      <AppText variant="title" style={{ marginBottom: theme.space[3] }}>
        {title}
      </AppText>
      <AppText color="secondary" style={{ marginBottom: theme.space[6] }}>
        {summary}
      </AppText>
      <Card>
        <AppText variant="label" color="tertiary">
          COMING IN {phase.toUpperCase()}
        </AppText>
      </Card>
    </Screen>
  );
}
