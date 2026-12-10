/**
 * Privacy Policy text. One source for the in-app screen and the public page at jointeamin.com/privacy
 * (both app/privacy.tsx). Keep it true to the code: when a feature starts collecting something new or
 * sends data to a new service, update this file and PRIVACY_UPDATED.
 */
import type { TermsSection } from '@/lib/terms';

export const PRIVACY_UPDATED = 'December 10, 2026';

export const PRIVACY_POLICY: TermsSection[] = [
  {
    title: 'Summary',
    bullets: [
      'We collect what you give us to run TeamIn: your account, profile, groups, schedules, messages and listings.',
      'We don’t sell your data, show ads, or use third-party analytics or tracking.',
      'Your location is used only while the app is open, rounded to about 1 km before it leaves your device for weather.',
      'You can delete your account and its data at any time from Me > Delete account.',
    ],
  },
  {
    title: 'Information you give us',
    bullets: [
      'Account: your email address, or your Apple or Google sign-in (Apple may give us a private relay address and your name; Google gives us your name, email address and profile photo link). If you set a password, only a one-way hash of it is stored by our sign-in provider; we never see it.',
      'Profile: display name, photo, and optional about, city and sports.',
      'Groups and schedules: groups you create or join, your role, events you create, RSVPs and guests, attendance, scores, sign-up slots, announcements and files shared with a group.',
      'Messages: chat messages, photos, meet-up spots, reactions and read receipts. Photos are re-encoded before upload so location metadata (EXIF) is removed.',
      'Marketplace: listings, photos, price, condition, an approximate location (rounded to about 1 km), offers and favorites.',
      'Player and coach directory (optional, adults only): your role, bio, sports and skill level, and an area rounded to about 1 km.',
      'Safety: reports you file, people you block, and when you accepted our Terms.',
      'Wallet: promo codes you redeem.',
      'Support: what you send to support@jointeamin.com.',
    ],
  },
  {
    title: 'Information collected automatically',
    bullets: [
      'Device location, only while the app is open and only if you allow it: used for local weather and directory distances. It is rounded to about 1 km before it is sent for weather and is not stored with your account.',
      'Push notification token for your device, if you allow notifications.',
      'Settings such as theme, text size, and notification and email preferences.',
      'Basic technical logs (such as IP address, device type and request times) kept by our hosting providers to run and secure the service.',
      'Event reminders and Live Activities are created on your device and stay there.',
    ],
  },
  {
    title: 'How we use information',
    bullets: [
      'To provide TeamIn: show your groups, schedules, chats and listings to the people they are shared with.',
      'To send notifications and, if push can’t reach you, email updates you can turn off. Group organizers can also have an announcement emailed to every member; they never see your address.',
      'To send service announcements about TeamIn, and offers and news only if you turn on Offers and news in Me. Every promotional email has an unsubscribe link.',
      'To keep TeamIn safe: review reports, remove content that breaks our rules, filter objectionable words, prevent abuse with rate limits, and enforce bans.',
      'To answer support requests.',
    ],
  },
  {
    title: 'Who can see your information',
    bullets: [
      'Members of your groups see your name, photo and what you post in the group.',
      'People you chat with see your messages.',
      'Marketplace listings, with your name and an approximate area, are visible to signed-in members.',
      'Your directory entry is visible to other adults in the directory only if you choose to be listed.',
      'TeamIn moderators can see reported content and the information needed to review it.',
    ],
  },
  {
    title: 'Service providers',
    paragraphs: ['We share data only with companies that help run TeamIn, and only for that purpose:'],
    bullets: [
      'Supabase: database, sign-in and file storage (United States).',
      'Vercel: hosting for jointeamin.com.',
      'Expo: app updates and delivery of push notifications.',
      'Apple: Sign in with Apple, push notifications, weather (Apple Weather) and maps and place names on iPhone.',
      'Google: Sign in with Google, if you choose it. Google tells us who you are; we don’t get your Google password or other Google data.',
      'Resend: sign-in codes and email notifications.',
      'OpenStreetMap: maps and place names on the website. Rounded coordinates or the place you type are sent when you look up a place.',
      'Google Calendar: only if you choose to add an event to it.',
      'Partner stores: when you tap Shop on a Wallet offer, you leave TeamIn for the partner’s site through an affiliate link. TeamIn counts the tap without recording who tapped, and may earn a commission if you buy. What you do on the partner’s site is covered by its own privacy policy.',
    ],
  },
  {
    title: 'What we don’t do',
    bullets: [
      'We don’t sell or rent your personal information.',
      'We don’t show ads or share data with advertisers or data brokers.',
      'We don’t use third-party analytics, tracking or profiling tools.',
      'TeamIn doesn’t process payments.',
    ],
  },
  {
    title: 'How long we keep information',
    bullets: [
      'Your account information is kept while your account is open.',
      'Weather lookups are cached for up to a day without your identity.',
      'A record of each notification we send you (type, push or email, its title and text, and whether it was delivered) is kept for 90 days to check delivery. For chat messages we keep only who wrote, never what they wrote.',
      'When you delete your account, we delete your sign-in, profile, details, directory entry, photos, listings, messages, reports you filed and other content you added, and remove you from your groups. Groups where you were the only member are deleted; in other groups another member becomes admin and the events you created stay with the group.',
      'Our hosting providers keep backups and technical logs for a limited time before they are deleted.',
    ],
  },
  {
    title: 'Your choices and rights',
    bullets: [
      'Edit your profile at any time from Me > Edit profile.',
      'Turn notifications and email updates on or off in Me.',
      'Leave the directory or groups whenever you like.',
      'Delete your account from Me > Delete account.',
      'To ask for a copy of your data or for help with anything else, email support@jointeamin.com.',
    ],
  },
  {
    title: 'Children',
    paragraphs: [
      'TeamIn is not for children under 13, and we don’t knowingly collect their information. Members under 18 need permission from a parent or guardian. The directory is for adults only. If you believe a child under 13 has an account, contact us and we will delete it.',
    ],
  },
  {
    title: 'Security',
    paragraphs: [
      'Data is encrypted in transit. Access is limited by per-row rules in our database so members only see what is shared with them. No system is perfectly secure, so please use a device lock and keep your sign-in email secure.',
    ],
  },
  {
    title: 'Changes',
    paragraphs: ['We will update this policy when our practices change and show the new date at the top. For significant changes we will tell you in the app.'],
  },
  {
    title: 'Contact',
    paragraphs: ['Questions about privacy: support@jointeamin.com.'],
  },
];
