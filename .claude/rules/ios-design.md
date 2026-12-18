---
paths:
  - "components/**/*.tsx"
  - "app/**/*.tsx"
  - "tailwind.config.ts"
  - "lib/ios-colors.ts"
---

# Design system (iOS feel)

Every surface should read like a native iOS screen, not a web dashboard.

- **Color tokens:** defined in `lib/ios-colors.ts`, exposed by `tailwind.config.ts`: `ios-bg/card/fill`, semantic `ios-blue/green/red/orange/indigo/teal/purple`, `ios-gray-1…6`, dark variants `ios-dark-bg/card/fill/text/subtle`. Use tokens, not raw hex in JSX.
- **Surfaces:** `rounded-3xl` cards → `rounded-2xl`/`rounded-xl` inner tiles → `rounded-lg` (concentric radius: outer = inner + padding).
- **Elevation:** `shadow-card` / `shadow-elevated` / `shadow-sheet`, not hard borders.
- **Type:** font is `Assistant` (Hebrew + Latin); root applies `antialiased`. `tabular-nums` on every dynamic number, `text-balance` on headings, `text-pretty` on multi-line body copy.
- **Motion:** `framer-motion` springs with `bounce: 0`; respect `useReducedMotion`. Press feedback is `active:scale-[0.96]`. List exact transition properties instead of `transition-all`. `AnimatePresence` uses `initial={false}` for default-state elements. Don't gate an element's removal on an exit-animation callback (see LESSONS.md, S7-7 banner).
- **Touch:** interactive targets at least 44×44px. `pt-safe`/`pb-safe` for notches.
- **RTL:** UI is `dir="rtl"` with Hebrew copy. Use logical properties (`ps-`/`pe-`, `start`/`end`) rather than `left`/`right`.
- **Money and icons:** amounts through `formatIlsAmount()` or `<Money />`; icons from `lucide-react`.
- **Tests:** keep existing `data-testid`s stable; Cypress specs depend on them.
