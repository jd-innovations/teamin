/**
 * Public surface of the theme system. Components import from '@/theme' only.
 * Primitives (gray, fontSize, ...) are intentionally NOT re-exported here.
 */
export { ThemeProvider, useTheme, useThemeContext, type ThemePreference } from './ThemeContext';
export { FontScaleProvider, useFontScale, type FontScalePreference } from './FontScaleContext';
export { darkTheme, lightTheme } from './tokens';
export type { Theme, SemanticColors, ColorScheme, TypographyRole } from './tokens';
