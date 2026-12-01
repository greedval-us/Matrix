# model 404 desktop appearance

The desktop client uses a macOS-inspired workspace with a neutral navigation rail, light content surfaces and a green accent for primary actions.

## Tokens

- Canvas: `#F5F5F7`; rail: `#ECECEF`; content: `#FFFFFF`.
- Primary text: `#202126`; secondary text: `#535966`; Matrix green accent: `#15803D` in light mode and the original `#22C55E` in dark mode. The light variant keeps white button labels and green icons readable.
- Typography: native system UI (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI Variable`, `Segoe UI`). No remote fonts.
- Controls use 12px corners, panels 18px and dialogs 24px. Panels have a fine border and a light shadow.
- Press feedback lasts 120ms, page and control transitions take 180ms, and dialogs open in 260ms. Reduced motion removes spatial transitions.

## Composition

The navigation rail contains the sections, appearance switch and update indicator. It starts collapsed in narrow windows and can be expanded. Home puts search and recent queries first, with notes and tasks below. Other sections offer quick access to creating a note or task from the rail. Search places the query beside the results on wide screens and stacks them in narrow windows.

Branding uses the supplied `src/public/matrix.png` in the navigation rail and launch screen; `matrix.ico` remains the Windows application icon. The launch screen keeps the original black background and green Matrix rain effect.

Appearance defaults to light and can switch to dark; the choice is stored locally. Both palettes use the same semantic variables. Error, warning and success surfaces have independent readable theme colors.

## Validation

Check home, search, results, dialogs, settings, catalogue and batch screens in light/dark modes. Inspect desktop and minimum window sizes, keyboard focus, modal Escape and reduced motion. Build a Windows portable executable and installer from the resulting sources. No backend access is needed to inspect the interface.
