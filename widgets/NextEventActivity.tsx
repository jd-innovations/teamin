import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, frame, lineLimit, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

/**
 * Lock Screen / Dynamic Island Live Activity for the user's next event.
 *
 * Runs in the widget extension's isolated runtime ('widget' directive): only @expo/ui/swift-ui
 * components, no hooks, no imports used inside, nothing from module scope. Everything it shows
 * comes in through props (JSON), so dates arrive as epoch milliseconds.
 *
 * The countdown is a SwiftUI timer Text, so it ticks on its own without updates from the app.
 * Colors are hierarchical system styles, which follow light/dark and the Lock Screen tint.
 * Started, updated and ended by lib/liveActivity.ios.ts.
 */
export interface NextEventProps {
  title: string;
  /** "Practice · Riverside Hawks U12" */
  subtitle: string;
  place: string;
  /** Epoch milliseconds. */
  startsAt: number;
  /** SF Symbol for the event kind. */
  symbol: 'figure.run' | 'sportscourt.fill' | 'person.3.fill';
  /** "Going", "Maybe", "Not going" or "" when not answered. */
  rsvp: string;
}

function NextEventActivity(props: NextEventProps, environment: LiveActivityEnvironment) {
  'widget';
  const start = new Date(props.startsAt);
  const countdownStart = new Date(Math.min(Date.now(), props.startsAt));
  const timer = { lower: countdownStart, upper: start };
  const muted = { type: 'hierarchical', style: 'secondary' } as const;
  const strong = { type: 'hierarchical', style: 'primary' } as const;
  const dim = environment.isLuminanceReduced === true;

  const countdown = (size: number) => (
    <Text timerInterval={timer} countsDown modifiers={[font({ size, weight: 'semibold' }), monospacedDigit(), foregroundStyle(strong)]} />
  );

  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 })]}>
        <Image systemName={props.symbol} size={28} modifiers={[foregroundStyle(dim ? muted : strong)]} />
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{props.subtitle}</Text>
          <Text modifiers={[font({ size: 17, weight: 'semibold' }), foregroundStyle(strong), lineLimit(1)]}>{props.title}</Text>
          <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{props.place}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>Starts in</Text>
          {countdown(22)}
          {props.rsvp ? <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{props.rsvp}</Text> : <Text> </Text>}
        </VStack>
      </HStack>
    ),
    compactLeading: <Image systemName={props.symbol} modifiers={[foregroundStyle(strong)]} />,
    compactTrailing: (
      <Text timerInterval={timer} countsDown modifiers={[font({ size: 14, weight: 'semibold' }), monospacedDigit(), frame({ maxWidth: 56 })]} />
    ),
    minimal: <Image systemName={props.symbol} modifiers={[foregroundStyle(strong)]} />,
    expandedLeading: (
      <HStack spacing={6} modifiers={[padding({ leading: 4 })]}>
        <Image systemName={props.symbol} modifiers={[foregroundStyle(strong)]} />
        <Text modifiers={[font({ size: 14, weight: 'semibold' }), lineLimit(1)]}>{props.title}</Text>
      </HStack>
    ),
    expandedTrailing: countdown(18),
    expandedBottom: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ horizontal: 4 })]}>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{props.subtitle}</Text>
        <HStack spacing={8}>
          <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>{props.place}</Text>
          <Spacer />
          {props.rsvp ? <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>{props.rsvp}</Text> : <Text> </Text>}
        </HStack>
      </VStack>
    ),
  };
}

export default createLiveActivity<NextEventProps>('NextEventActivity', NextEventActivity);
