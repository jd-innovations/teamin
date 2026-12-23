/**
 * TeamIn design tokens.
 *
 * Three layers, per the PRD:
 *   1. Primitive tokens  — raw scales. Never referenced by components.
 *   2. Semantic tokens   — purpose-mapped. The ONLY layer components may use.
 *   3. Component tokens  — added later once repeated patterns emerge.
 *
 * This single file is shared by iOS and web. There is no separate stylesheet.
 * Rule of thumb: if a component file contains a hex value or a bare pixel
 * number for spacing/type/radius, it is wrong and should be using a token.
 */

// ---------------------------------------------------------------------------
// 1. PRIMITIVES
// ---------------------------------------------------------------------------

/**
 * Neutral gray scale. Pure neutral (no warm/cool tint) so user photos are the
 * only source of color on screen. 0 = white, 1000 = black.
 */
export const gray = {
  0: '#FFFFFF',
  50: '#F7F7F7',
  100: '#EFEFEF',
  200: '#E2E2E2',
  300: '#CFCFCF',
  400: '#ADADAD',
  500: '#8A8A8A',
  600: '#6B6B6B',
  700: '#4F4F4F',
  800: '#333333',
  900: '#1F1F1F',
  950: '#121212',
  1000: '#000000',
} as const;

/**
 * Native splash screen backgrounds, exactly as app.json's expo-splash-screen plugin sets them, so the in-app copy of
 * the splash (components/LaunchReveal) lines up with it pixel for pixel.
 */
export const splash = {
  light: '#FFFFFF',
  dark: '#111111',
} as const;

/**
 * The one brand color: the orange "!" of the TEAM!N logo. Used sparingly as an accent (the Home greeting), never for
 * buttons or body text, so the interface stays monochrome.
 */
export const brand = {
  orange: '#EC6F2E',
  orangeOnDark: '#F07A3A',
} as const;

/**
 * Red for actions that destroy data (Delete account). Apple's accessible system red, light and dark, so the bold label
 * keeps 4.5:1 contrast. Only for destructive actions, never status text or decoration.
 */
export const danger = {
  red: '#D70015',
  redOnDark: '#FF6961',
} as const;

/**
 * Team colors: the fill behind a team's initials (and its cover) until someone uploads a cover photo, so teams tell
 * apart at a glance. Mid-dark hues, each at least 4.5:1 against white text, used in both themes. Orange is left out so
 * the brand accent stays unique.
 */
export const teamTint = [
  '#0F766E', // teal
  '#1D4ED8', // blue
  '#4338CA', // indigo
  '#7E22CE', // purple
  '#BE185D', // pink
  '#B91C1C', // red
  '#15803D', // green
  '#0369A1', // sky
] as const;

/**
 * Event type tags (Game, Practice, Social): a soft tint with dark text in light mode, a deep tint with bright text in
 * dark mode. Every pair passes 4.5:1. The practice orange is deeper than the brand orange, which stays a logo accent.
 */
export const eventKindTint = {
  light: {
    game: { fill: '#DCFCE7', text: '#166534' },
    practice: { fill: '#FFEDD5', text: '#9A3412' },
    social: { fill: '#DBEAFE', text: '#1E40AF' },
  },
  dark: {
    game: { fill: '#14532D', text: '#86EFAC' },
    practice: { fill: '#7C2D12', text: '#FDBA74' },
    social: { fill: '#1E3A8A', text: '#93C5FD' },
  },
} as const;

/** Spacing scale in dp/px. 4-point base with a tighter 2 at the bottom. */
export const space = {
  0: 0,
  1: 2,
  2: 4,
  3: 8,
  4: 12,
  5: 16,
  6: 20,
  7: 24,
  8: 32,
  9: 40,
  10: 48,
  11: 64,
} as const;

/** Base type scale (unscaled). AppText multiplies by the active font scale. */
export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 20,
  '2xl': 24,
  '3xl': 30,
  '4xl': 36,
} as const;

/** Line heights paired 1:1 with fontSize keys. */
export const lineHeight = {
  xs: 16,
  sm: 20,
  md: 22,
  lg: 24,
  xl: 28,
  '2xl': 32,
  '3xl': 38,
  '4xl': 44,
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const radius = {
  none: 0,
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

export const borderWidth = {
  hairline: 0.5,
  thin: 1,
  thick: 2,
} as const;

export const opacity = {
  disabled: 0.4,
  pressed: 0.7,
  overlay: 0.5,
} as const;

/** Motion: durations in ms, distances in px. Everything that moves also checks Reduce Motion. */
export const motion = {
  /** Sheet backdrop fade and the fallback fade when Reduce Motion is on. */
  fade: 200,
  /** Sheet closing (slide down). Opening is a spring. */
  sheetOut: 220,
  /** iOS: report a sheet closed after this long if the Modal's onDismiss never arrives. */
  dismissFallback: 600,
  /** Sign-in photo: one slow zoom in (or back out), looped both ways. */
  backdropDrift: 20000,
  /** How far the sign-in photo zooms in (scale). */
  backdropZoom: 1.15,
  /** Drag a sheet down this far (or flick it) to close it. */
  dragToClose: 96,
  /** Web: a new page fades in while rising this far. */
  pageIn: 180,
  pageRise: 8,
  /** Launch: keep the splash up at most this long after sign-in state is known, waiting for teams and events. */
  launchHold: 1500,
  /** Launch: the !N mark squeezes (to launchSqueezeScale), then zooms through (to launchZoomScale) as it fades. */
  launchSqueeze: 150,
  launchSqueezeScale: 0.86,
  launchZoom: 550,
  launchZoomScale: 9,
  /** Launch: the splash background starts fading this long after the zoom begins, over launchFade. */
  launchFadeDelay: 350,
  launchFade: 350,
} as const;

/** Layout constraints shared by both surfaces. */
export const layout = {
  /** Max content width on wide (web) viewports so text lines stay readable. */
  contentMaxWidth: 720,
  /** Minimum touch target per Apple HIG. */
  minTouchTarget: 44,
  /** Web viewport width from which the tab bar moves from the bottom to a left sidebar. */
  sidebarBreakpoint: 1024,
  /** Width of the !N mark on the splash: app.json's expo-splash-screen imageWidth. */
  splashMark: 120,
} as const;

/**
 * Font-scale multipliers for the in-app picker. "default" applies no extra
 * multiplier on top of OS Dynamic Type; the others stack on top of it.
 * Values are starting points and are expected to be tuned on device.
 */
export const fontScale = {
  default: 1,
  large: 1.15,
  extraLarge: 1.3,
} as const;

// ---------------------------------------------------------------------------
// 2. SEMANTIC TOKENS
// ---------------------------------------------------------------------------

/**
 * Semantic typography roles. Each maps to a primitive size/line-height/weight.
 * Components pick a role ("body", "title") rather than a size.
 */
export const typography = {
  display: { fontSize: fontSize['4xl'], lineHeight: lineHeight['4xl'], fontWeight: fontWeight.bold },
  title: { fontSize: fontSize['2xl'], lineHeight: lineHeight['2xl'], fontWeight: fontWeight.bold },
  heading: { fontSize: fontSize.xl, lineHeight: lineHeight.xl, fontWeight: fontWeight.semibold },
  subheading: { fontSize: fontSize.lg, lineHeight: lineHeight.lg, fontWeight: fontWeight.semibold },
  body: { fontSize: fontSize.md, lineHeight: lineHeight.md, fontWeight: fontWeight.regular },
  bodyStrong: { fontSize: fontSize.md, lineHeight: lineHeight.md, fontWeight: fontWeight.semibold },
  bodySmall: { fontSize: fontSize.sm, lineHeight: lineHeight.sm, fontWeight: fontWeight.regular },
  label: { fontSize: fontSize.sm, lineHeight: lineHeight.sm, fontWeight: fontWeight.medium },
  caption: { fontSize: fontSize.xs, lineHeight: lineHeight.xs, fontWeight: fontWeight.regular },
} as const;

export type TypographyRole = keyof typeof typography;

/**
 * Semantic color roles. Both themes must define every key so a component
 * never has to know which mode is active.
 *
 * Taxonomy borrowed from the reference repo (surface / on-surface / border /
 * action / status); values are monochrome per the PRD. Status roles are
 * deliberately grayscale for now and rely on iconography and copy to carry
 * meaning; if that proves insufficient in QA they are the one place a
 * restrained tint could be introduced without breaking the monochrome rule.
 */
export interface SemanticColors {
  background: {
    /** Main screen canvas. */
    primary: string;
    /** Grouped / inset sections behind cards. */
    secondary: string;
    /** Deepest recessed area (e.g. input wells on dark). */
    tertiary: string;
  };
  surface: {
    /** Default card. */
    card: string;
    /** Sheets, popovers, anything floating above cards. */
    elevated: string;
    /** Inset content within a card (e.g. quoted message). */
    sunken: string;
    /** High-contrast inverted surface (toasts, primary buttons). */
    inverse: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    disabled: string;
    /** Text on `surface.inverse` / `action.primary.background`. */
    inverse: string;
    /** Text on `overlay` or a photo: white in both themes. */
    onOverlay: string;
    link: string;
    /** Brand accent (the logo's orange "!"). Decorative only: a glyph or two at large sizes, never whole sentences. */
    brand: string;
    /** Label of a destructive action (red). */
    danger: string;
  };
  icon: {
    primary: string;
    secondary: string;
    disabled: string;
    inverse: string;
    /** Icons on `overlay` or a photo: white in both themes. */
    onOverlay: string;
  };
  border: {
    subtle: string;
    default: string;
    strong: string;
    focus: string;
  };
  action: {
    primary: { background: string; backgroundPressed: string; text: string };
    secondary: { background: string; backgroundPressed: string; text: string; border: string };
    ghost: { background: string; backgroundPressed: string; text: string };
    /** Text-only destructive action: a red label, no fill. */
    destructiveGhost: { background: string; backgroundPressed: string; text: string };
    destructive: { background: string; backgroundPressed: string; text: string };
  };
  status: {
    success: { foreground: string; background: string };
    warning: { foreground: string; background: string };
    danger: { foreground: string; background: string };
    info: { foreground: string; background: string };
  };
  /** Tab bar / nav chrome. */
  nav: {
    background: string;
    border: string;
    itemActive: string;
    itemInactive: string;
  };
  overlay: string;
  /** QR codes: always dark on light in both themes, so phone cameras can read them. */
  qr: { foreground: string; background: string };
  /** Fills for a team without a cover photo, picked per team by `teamTintIndex`. Text and icons on them use `onOverlay`. */
  teamTint: readonly string[];
  /** Event type tag colors (`EventKindBadge`): fill and text per kind. */
  eventKind: Record<'game' | 'practice' | 'social', { fill: string; text: string }>;
  /** Full-screen photo viewer backdrop: near-black in both themes, like Photos. */
  photoViewer: string;
  /**
   * Tint over the sign-in background photo, as a CSS linear-gradient (top to bottom): a white wash in light mode, a
   * dark dim in dark mode, both darkening at the bottom so the white footer link reads on the court.
   */
  photoScrim: string;
  /** A CSS gradient at the top of a cover photo, so the white clock and battery read on bright pictures. */
  coverScrim: string;
  /** Behind the !N mark at launch: the native splash background (follows the phone's appearance, not the app's). */
  launch: string;
}

/** Same in both themes: it sits on a photo. */
const coverScrim = 'linear-gradient(180deg, rgba(0, 0, 0, 0.45) 0%, rgba(0, 0, 0, 0) 100%)';

export const lightColors: SemanticColors = {
  background: {
    primary: gray[0],
    secondary: gray[50],
    tertiary: gray[100],
  },
  surface: {
    card: gray[0],
    elevated: gray[0],
    sunken: gray[50],
    inverse: gray[900],
  },
  text: {
    primary: gray[900],
    secondary: gray[600],
    tertiary: gray[500],
    disabled: gray[400],
    inverse: gray[0],
    onOverlay: gray[0],
    link: gray[900],
    brand: brand.orange,
    danger: danger.red,
  },
  icon: {
    primary: gray[900],
    secondary: gray[600],
    disabled: gray[400],
    inverse: gray[0],
    onOverlay: gray[0],
  },
  border: {
    subtle: gray[100],
    default: gray[200],
    strong: gray[400],
    focus: gray[900],
  },
  action: {
    primary: { background: gray[900], backgroundPressed: gray[700], text: gray[0] },
    secondary: { background: gray[0], backgroundPressed: gray[100], text: gray[900], border: gray[300] },
    ghost: { background: 'transparent', backgroundPressed: gray[100], text: gray[900] },
    destructiveGhost: { background: 'transparent', backgroundPressed: gray[100], text: danger.red },
    destructive: { background: gray[900], backgroundPressed: gray[700], text: gray[0] },
  },
  status: {
    success: { foreground: gray[900], background: gray[100] },
    warning: { foreground: gray[900], background: gray[100] },
    danger: { foreground: gray[900], background: gray[100] },
    info: { foreground: gray[700], background: gray[50] },
  },
  nav: {
    background: gray[0],
    border: gray[200],
    itemActive: gray[900],
    itemInactive: gray[500],
  },
  overlay: 'rgba(0, 0, 0, 0.5)',
  qr: { foreground: gray[1000], background: gray[0] },
  teamTint,
  eventKind: eventKindTint.light,
  photoViewer: 'rgba(0, 0, 0, 0.96)',
  photoScrim:
    'linear-gradient(180deg, rgba(255, 255, 255, 0.62) 0%, rgba(255, 255, 255, 0.5) 50%, rgba(255, 255, 255, 0.5) 74%, rgba(255, 255, 255, 0) 88%, rgba(0, 0, 0, 0.3) 100%)',
  launch: splash.light,
  coverScrim: coverScrim,
};

export const darkColors: SemanticColors = {
  background: {
    primary: gray[1000],
    secondary: gray[950],
    tertiary: gray[900],
  },
  surface: {
    card: gray[950],
    elevated: gray[900],
    sunken: gray[1000],
    inverse: gray[50],
  },
  text: {
    primary: gray[50],
    secondary: gray[400],
    tertiary: gray[500],
    disabled: gray[600],
    inverse: gray[950],
    onOverlay: gray[0],
    link: gray[50],
    brand: brand.orangeOnDark,
    danger: danger.redOnDark,
  },
  icon: {
    primary: gray[50],
    secondary: gray[400],
    disabled: gray[600],
    inverse: gray[950],
    onOverlay: gray[0],
  },
  border: {
    subtle: gray[900],
    default: gray[800],
    strong: gray[600],
    focus: gray[50],
  },
  action: {
    primary: { background: gray[50], backgroundPressed: gray[300], text: gray[950] },
    secondary: { background: gray[950], backgroundPressed: gray[800], text: gray[50], border: gray[700] },
    ghost: { background: 'transparent', backgroundPressed: gray[800], text: gray[50] },
    destructiveGhost: { background: 'transparent', backgroundPressed: gray[800], text: danger.redOnDark },
    destructive: { background: gray[50], backgroundPressed: gray[300], text: gray[950] },
  },
  status: {
    success: { foreground: gray[50], background: gray[800] },
    warning: { foreground: gray[50], background: gray[800] },
    danger: { foreground: gray[50], background: gray[800] },
    info: { foreground: gray[300], background: gray[900] },
  },
  nav: {
    background: gray[1000],
    border: gray[800],
    itemActive: gray[50],
    itemInactive: gray[500],
  },
  overlay: 'rgba(0, 0, 0, 0.7)',
  qr: { foreground: gray[1000], background: gray[0] },
  teamTint,
  eventKind: eventKindTint.dark,
  photoViewer: 'rgba(0, 0, 0, 0.96)',
  photoScrim: 'linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.62) 55%, rgba(0, 0, 0, 0.45) 75%, rgba(0, 0, 0, 0.6) 100%)',
  launch: splash.dark,
  coverScrim: coverScrim,
};

// ---------------------------------------------------------------------------
// THEME OBJECT — what components actually consume via useTheme()
// ---------------------------------------------------------------------------

export type ColorScheme = 'light' | 'dark';

export interface Theme {
  scheme: ColorScheme;
  color: SemanticColors;
  space: typeof space;
  radius: typeof radius;
  borderWidth: typeof borderWidth;
  opacity: typeof opacity;
  motion: typeof motion;
  typography: typeof typography;
  layout: typeof layout;
}

export const lightTheme: Theme = {
  scheme: 'light',
  color: lightColors,
  space,
  radius,
  borderWidth,
  opacity,
  motion,
  typography,
  layout,
};

export const darkTheme: Theme = {
  scheme: 'dark',
  color: darkColors,
  space,
  radius,
  borderWidth,
  opacity,
  motion,
  typography,
  layout,
};
