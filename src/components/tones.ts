/** Shared section identity colors. Each area of the app has one accent. */

export type SectionTone =
  | 'home'
  | 'inbox'
  | 'contacts'
  | 'occasions'
  | 'campaigns'
  | 'reports'
  | 'tools'
  | 'settings'
  | 'gold';

export interface ToneStyle {
  /** Solid accent tile with white icon. */
  tile: string;
  /** Strong accent text. */
  text: string;
  /** Soft tinted surface. */
  soft: string;
  /** Solid accent bar. */
  rail: string;
  /** Accent icon color. */
  icon: string;
  /** Soft border. */
  border: string;
  /** Tinted page header surface. */
  page: string;
}

export const TONE_STYLE: Record<SectionTone, ToneStyle> = {
  home: {
    tile: 'bg-forest text-white',
    text: 'text-forest',
    soft: 'bg-forest/[0.07]',
    rail: 'bg-forest',
    icon: 'text-forest',
    border: 'border-forest/20',
    page: 'bg-gradient-to-bl from-forest to-night',
  },
  inbox: {
    tile: 'bg-inbox-personal text-white',
    text: 'text-inbox-personal',
    soft: 'bg-inbox-personal-soft',
    rail: 'bg-inbox-personal',
    icon: 'text-inbox-personal',
    border: 'border-inbox-personal/25',
    page: 'bg-inbox-personal-soft',
  },
  contacts: {
    tile: 'bg-contacts text-white',
    text: 'text-contacts',
    soft: 'bg-contacts-soft',
    rail: 'bg-contacts',
    icon: 'text-contacts',
    border: 'border-contacts/25',
    page: 'bg-contacts-soft',
  },
  occasions: {
    tile: 'bg-occasions text-white',
    text: 'text-occasions',
    soft: 'bg-occasions-soft',
    rail: 'bg-occasions',
    icon: 'text-occasions',
    border: 'border-occasions/25',
    page: 'bg-occasions-soft',
  },
  campaigns: {
    tile: 'bg-campaigns text-white',
    text: 'text-campaigns',
    soft: 'bg-campaigns-soft',
    rail: 'bg-campaigns',
    icon: 'text-campaigns',
    border: 'border-campaigns/25',
    page: 'bg-campaigns-soft',
  },
  reports: {
    tile: 'bg-reports text-white',
    text: 'text-reports',
    soft: 'bg-reports-soft',
    rail: 'bg-reports',
    icon: 'text-reports',
    border: 'border-reports/25',
    page: 'bg-reports-soft',
  },
  tools: {
    tile: 'bg-tools text-white',
    text: 'text-tools',
    soft: 'bg-tools-soft',
    rail: 'bg-tools',
    icon: 'text-tools',
    border: 'border-tools/25',
    page: 'bg-tools-soft',
  },
  settings: {
    tile: 'bg-settings text-white',
    text: 'text-settings',
    soft: 'bg-settings-soft',
    rail: 'bg-settings',
    icon: 'text-settings',
    border: 'border-settings/25',
    page: 'bg-settings-soft',
  },
  gold: {
    tile: 'bg-gold-ink text-white',
    text: 'text-gold-ink',
    soft: 'bg-gold-soft',
    rail: 'bg-gold',
    icon: 'text-gold-ink',
    border: 'border-gold/50',
    page: 'bg-gold-soft',
  },
};

export function sectionToneFor(to: string): SectionTone {
  if (to === '/') return 'home';
  if (to.startsWith('/inbox')) return 'inbox';
  if (to.startsWith('/contacts')) return 'contacts';
  if (to.startsWith('/occasions')) return 'occasions';
  if (to.startsWith('/campaigns')) return 'campaigns';
  if (to.startsWith('/reports') || to.startsWith('/my-report')) return 'reports';
  if (to === '/followups') return 'gold';
  if (
    to === '/costs' ||
    to.startsWith('/outbox') ||
    to === '/queue' ||
    to === '/sims' ||
    to === '/archive' ||
    to === '/compliance' ||
    to === '/guide' ||
    to === '/privacy'
  ) {
    return 'tools';
  }
  return 'settings';
}
