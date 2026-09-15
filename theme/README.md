# theme/

Single source of truth for every visual value in the app.

- `tokens.ts` — primitive scales (gray, space, fontSize, radius) and the semantic
  layer built on them (`lightTheme`, `darkTheme`, `typography`).
- `ThemeContext.tsx` — system/light/dark preference + resolved theme.
- `FontScaleContext.tsx` — default/large/extra-large multiplier.

Rules:

1. Components consume tokens only through `useTheme()` / `useFontScale()`.
2. Components never import primitives (`gray`, `fontSize`) directly.
3. No raw hex or bare pixel values in any `components/` or `app/` file.
