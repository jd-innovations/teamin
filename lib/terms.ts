/**
 * Terms of Use and Community Guidelines (docs/moderation-design.md, section 1).
 *
 * One source for the in-app screen and the public page at jointeamin.com/terms (both app/terms.tsx).
 * Changing the meaning of these terms: bump TERMS_VERSION here and app.current_terms_version() in a
 * migration, so everyone is asked to accept again.
 */
export const TERMS_VERSION = 2;
export const TERMS_UPDATED = 'November 30, 2026';
export const SUPPORT_EMAIL = 'support@jointeamin.com';

export interface TermsSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

/** The short version shown on the accept screen. */
export const TERMS_SUMMARY: string[] = [
  'There is no tolerance for objectionable content or abusive users on TeamIn.',
  'No harassment, hate, threats, sexual content, spam, scams or prohibited items.',
  'Report anything that breaks these rules. Moderators review reports within 24 hours and can remove content and ban accounts.',
  'Block anyone you don’t want to hear from.',
];

export const COMMUNITY_GUIDELINES: TermsSection[] = [
  {
    title: 'Be respectful',
    bullets: [
      'No harassment, bullying, intimidation or threats.',
      'No hate speech or attacks on people because of race, ethnicity, national origin, religion, disability, sex, gender identity, sexual orientation or age.',
      'Disagree about the game, not the person.',
    ],
  },
  {
    title: 'Keep it appropriate',
    bullets: [
      'No sexual content or nudity.',
      'No graphic violence or content that encourages self-harm.',
      'No content that promotes illegal activity.',
    ],
  },
  {
    title: 'Be honest',
    bullets: [
      'No spam, scams, fake listings or misleading offers.',
      'Don’t pretend to be another person, team or organization.',
      'Use your own account; don’t share it or create accounts to get around a ban.',
    ],
  },
  {
    title: 'Marketplace rules',
    paragraphs: ['Sell sports gear you own and describe it accurately. These items aren’t allowed:'],
    bullets: [
      'Weapons, ammunition and explosives.',
      'Drugs, alcohol, tobacco, vapes and supplements with unapproved ingredients.',
      'Stolen, counterfeit or recalled items.',
      'Animals, and anything illegal to sell where you live.',
    ],
  },
  {
    title: 'Lessons and coaching',
    paragraphs: ['Anyone offering lessons on TeamIn must be 18 or older and must:'],
    bullets: [
      'Describe their experience, prices and what a lesson includes honestly. Don’t claim certifications or background checks you don’t have.',
      'Coach in public places such as courts, fields and facilities, and welcome a parent or guardian at lessons with anyone under 18.',
      'Keep messages with young players appropriate and include their parent or guardian.',
      'Never ask for payment for lessons that haven’t happened yet beyond what was clearly agreed.',
    ],
  },
  {
    title: 'Protect privacy',
    bullets: [
      'Don’t share someone else’s personal information (address, phone number, photos of minors) without permission.',
      'Meet in public places for marketplace pickups. TeamIn doesn’t process payments.',
    ],
  },
  {
    title: 'Report and block',
    paragraphs: [
      'Report a message by long-pressing it (right-click on the web). Report a member, listing, group, event, announcement or file from its “…” menu or Report button. Block a member from their profile.',
      'Moderators review every report within 24 hours. We remove content that breaks these guidelines and ban accounts that do it, sometimes without warning.',
    ],
  },
];

export const TERMS_OF_USE: TermsSection[] = [
  {
    title: '1. Agreement',
    paragraphs: [
      'TeamIn is an app for sports groups: schedules, chat, a marketplace for gear and lessons, and a player and coach directory. By creating an account or using TeamIn you agree to these Terms of Use and the Community Guidelines above. If you don’t agree, don’t use TeamIn.',
    ],
  },
  {
    title: '2. Who can use TeamIn',
    paragraphs: [
      'You must be at least 13 years old. If you are under 18, you need permission from a parent or guardian. The player and coach directory is for adults only.',
    ],
  },
  {
    title: '3. Your account',
    paragraphs: [
      'Keep your account secure and your information accurate. You are responsible for what happens on your account. You can delete your account at any time from Me > Delete account.',
    ],
  },
  {
    title: '4. Your content',
    paragraphs: [
      'You own what you post. You give TeamIn permission to store, display and send it to the people you share it with, only to run the service. You are responsible for your content and confirm you have the right to post it.',
    ],
  },
  {
    title: '5. No tolerance for objectionable content or abusive users',
    paragraphs: [
      'Objectionable content and abusive behavior aren’t allowed anywhere on TeamIn. We filter some objectionable words automatically. We may remove any content and suspend or permanently ban any account that breaks these terms or the Community Guidelines, with or without notice.',
    ],
  },
  {
    title: '6. Reporting and blocking',
    paragraphs: [
      'You can report content and members and block members inside the app. We review reports within 24 hours and act on content that breaks the rules, including removing it and banning the account that posted it.',
    ],
  },
  {
    title: '7. Marketplace',
    paragraphs: [
      'Marketplace sales are between buyers and sellers. TeamIn isn’t a party to them, doesn’t handle payments, and doesn’t guarantee items, listings or users. Follow the marketplace rules and local laws.',
      'Lessons are arranged between coaches and the people who book them. TeamIn doesn’t employ, vet, background-check, insure or recommend coaches, isn’t a party to lesson arrangements and doesn’t handle payments. Coaches are responsible for any licenses, insurance and taxes their work requires. Parents and guardians decide whether a coach is right for their child.',
      'Report any safety concern involving a minor right away. We review those reports first and may remove listings and ban accounts immediately.',
    ],
  },
  {
    title: '8. Groups and organizers',
    paragraphs: [
      'Group admins and managers run their groups, including who can join and what gets posted there. Our Community Guidelines apply in every group.',
    ],
  },
  {
    title: '9. Third-party services',
    paragraphs: [
      'Weather comes from Apple Weather. Maps and place names come from Apple and OpenStreetMap. They are provided as is and may be inaccurate. Always check conditions yourself before you play.',
    ],
  },
  {
    title: '10. Disclaimers and limits',
    paragraphs: [
      'TeamIn is provided “as is” without warranties. To the extent the law allows, TeamIn is not liable for indirect or consequential damages, or for what users post, sell or do, online or in person.',
    ],
  },
  {
    title: '11. Changes',
    paragraphs: [
      'We may update these terms. When the changes matter, we’ll ask you to accept them again before you keep using TeamIn.',
    ],
  },
  {
    title: '12. Contact',
    paragraphs: [`Questions or concerns: ${SUPPORT_EMAIL}.`],
  },
];
