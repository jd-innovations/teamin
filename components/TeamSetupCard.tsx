import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { setupHint, nextSetupStep, type SetupStep, type SetupStepKey } from '@/lib/teamSetup';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

export interface TeamSetupCardProps {
  steps: SetupStep[];
  /** Runs a step: invite opens the invite sheet, event opens New event. */
  onStep: (key: SetupStepKey) => void;
  /**
   * full (team screen): every step as a row, and a button to hide the card.
   * compact (Home): team name, progress, the next step and "See all steps".
   */
  variant: 'full' | 'compact';
  /** compact only. */
  teamName?: string;
  onSeeAll?: () => void;
  /** full only. */
  onHide?: () => void;
}

/** "Finish setting up · 1 of 3" for new teams (lib/teamSetup.ts). Shown only to organizers. */
export function TeamSetupCard({ steps, onStep, variant, teamName, onSeeAll, onHide }: TeamSetupCardProps) {
  const theme = useTheme();
  const done = steps.filter((s) => s.done).length;
  const next = nextSetupStep(steps);
  const progress = `${done} of ${steps.length}`;

  const bar = (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Setup ${progress} done`}
      accessibilityValue={{ min: 0, max: steps.length, now: done }}
      style={{ height: theme.space[2], borderRadius: theme.radius.full, backgroundColor: theme.color.border.subtle, overflow: 'hidden' }}
    >
      <View style={{ height: theme.space[2], width: `${(done * 100) / steps.length}%`, backgroundColor: theme.color.action.primary.background }} />
    </View>
  );

  if (variant === 'compact') {
    return (
      <Card style={{ gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[3] }}>
          <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {teamName}
          </AppText>
          <AppText variant="bodySmall" color="secondary">
            {progress}
          </AppText>
        </View>
        {bar}
        <AppText variant="bodySmall" color="secondary">
          {setupHint(steps)}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
          {next ? <Button label={next.title} size="sm" onPress={() => onStep(next.key)} /> : null}
          {onSeeAll ? <Button label="See all steps" size="sm" variant="secondary" onPress={onSeeAll} /> : null}
        </View>
      </Card>
    );
  }

  return (
    <Card padded={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2], paddingLeft: theme.space[5], paddingRight: theme.space[2], paddingTop: theme.space[4], paddingBottom: theme.space[4] }}>
        <View style={{ flex: 1, gap: theme.space[2] }}>
          <AppText variant="subheading">{next ? 'Finish setting up' : 'Your team is set up'}</AppText>
          <AppText variant="bodySmall" color="secondary">
            {`${progress} done`}
          </AppText>
          {bar}
        </View>
        {onHide ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hide checklist"
            onPress={onHide}
            hitSlop={theme.space[2]}
            style={{ minWidth: theme.layout.minTouchTarget, minHeight: theme.layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="close" size={theme.space[6]} color={theme.color.icon.secondary} />
          </Pressable>
        ) : null}
      </View>
      {steps.map((step) => (
        <Pressable
          key={step.key}
          accessibilityRole="button"
          accessibilityState={{ disabled: step.done, checked: step.done }}
          disabled={step.done}
          onPress={() => onStep(step.key)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[4],
            paddingHorizontal: theme.space[5],
            paddingVertical: theme.space[4],
            borderTopWidth: theme.borderWidth.thin,
            borderTopColor: theme.color.border.subtle,
            opacity: pressed ? theme.opacity.pressed : 1,
          })}
        >
          <Ionicons
            name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
            size={theme.space[7]}
            color={step.done ? theme.color.icon.primary : theme.color.icon.secondary}
          />
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <AppText variant="bodyStrong">{step.title}</AppText>
            <AppText variant="bodySmall" color="secondary">
              {step.detail}
            </AppText>
          </View>
          {step.done ? null : <Ionicons name="chevron-forward" size={theme.space[5]} color={theme.color.icon.secondary} />}
        </Pressable>
      ))}
    </Card>
  );
}
