/**
 * Support page text. One source for the public page at jointeamin.com/support (app/support.tsx), which is the
 * App Store listing's Support URL. Keep answers true to the app: when a flow moves, update it here.
 */
import type { TermsSection } from '@/lib/terms';

export const SUPPORT_FAQ: TermsSection[] = [
  {
    title: 'Getting started',
    bullets: [
      'Join a team: ask your coach or organizer for a join code or invite link, then enter the code on the Groups tab (or tap the link).',
      'Start a team: tap + on the Groups tab, name your group, and share the invite from the group screen (QR code, Messages or a link).',
      'Sign in with Apple or your email address. With email we send a one-time code; you can add a password later in Me > Password.',
    ],
  },
  {
    title: 'Schedules and notifications',
    bullets: [
      'Answer Going, Maybe or Not going on any event. Group admins and co-managers create, edit and cancel events.',
      'Turn notifications on or off by type in Me > Notifications. If push is off, TeamIn can email you team updates instead.',
      'Subscribe to your team calendar from Me > Calendar sync, or add a single event from its screen.',
    ],
  },
  {
    title: 'Marketplace',
    bullets: [
      'TeamIn does not process payments. You arrange payment and pickup directly with the buyer or seller; meet in a public place.',
      'Listings show an approximate area, never your exact address.',
    ],
  },
  {
    title: 'Safety',
    bullets: [
      'Report a message: long-press it (right-click on the web) and choose Report.',
      'Report or block a person, listing, group or event from the ••• menu on its screen. Blocked people can’t message you, and you won’t see their messages or listings.',
      'Our team reviews reports, usually within 24 hours, and lets you know when a report has been handled.',
      'If someone is in immediate danger, contact local emergency services first.',
    ],
  },
  {
    title: 'Your account',
    bullets: [
      'Change your name and photo in Me > Edit profile.',
      'Delete your account in Me > Delete account. This permanently erases your account and the personal data tied to it (see the Privacy Policy for details).',
      'Forgot your password? Tap Forgot password? on the sign-in screen; we email a code, then you choose a new password.',
    ],
  },
];
