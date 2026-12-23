# model 404 desktop appearance

The desktop client uses a macOS-inspired workspace with a neutral navigation rail, light content surfaces and a green accent for primary actions.

## Tokens

- Canvas: `#F5F5F7`; rail: `#ECECEF`; content: `#FFFFFF`.
- Primary text: `#202126`; secondary text: `#535966`; Matrix green accent: `#15803D` in light mode and the original `#22C55E` in dark mode. The light variant keeps white button labels and green icons readable.
- Typography: native system UI (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI Variable`, `Segoe UI`). No remote fonts.
- Compact density uses 9px corners for controls, 13px for panels and 18px for dialogs. Comfortable density uses 12px, 18px and 24px respectively. Both keep the fine panel border and light shadow.
- Press feedback lasts 120ms, page and control transitions take 180ms, and dialogs open in 260ms. Reduced motion removes spatial transitions.

## Composition

The navigation rail contains the sections, appearance switch and update indicator. It starts collapsed in narrow windows and can be expanded. Home puts search and recent queries first, with notes and tasks below. Other sections offer quick access to creating a note or task from the rail. Search places the query beside the results on wide screens and stacks them in narrow windows.

Branding uses the supplied `src/public/matrix.png` in the navigation rail and launch screen; `matrix.ico` remains the Windows application icon. The launch screen keeps the original black background and green Matrix rain effect.

Appearance defaults to light and can switch to dark; the choice is stored locally. Both palettes use the same semantic variables. Error, warning and success surfaces have independent readable theme colors.

## Workspace interactions

- Ctrl+K opens quick navigation for sections, actions and open search tabs. Filter by words in any order. Use arrow keys and Enter to choose an item or Escape to return to the opener. Ctrl+F focuses a visible search input in the current dialog or page.
- The sidebar links to the system page and shows the latest known index status. The tooltip includes the check time. The indicator reuses search and system page responses without polling in the background.
- Settings keeps the connection draft while switching between connection and appearance. Editing either credential field clears the previous test result. Discarding changes restores the saved endpoint and clears the new key. The saved key stays redacted.
- Theme previews use the application palette and follow the selected density. Changing either preference applies immediately and saves it locally. Compact is the default.
- Quick search opens results in a new tab. Advanced search carries the selected field and draft into a new tab without running the query. Repeating a history entry uses the same search workflow.
- Selecting a field focuses its input. A focused tab can be renamed with F2 or a double click. Enter commits the change and Escape cancels it. Narrow windows offer a shortcut from the field picker to the results.
- In the note and task dialogs, Ctrl+Enter or Command+Enter saves the form. Escape dismisses an idle dialog. Clearing history or deleting a note or task requires confirmation.
- History filters by query or field name. The catalogue combines text, type and verification filters before sorting and pagination. Its totals reflect all matching sources. Selecting a source opens the full description and the search fields reported by the server. Clearing filters preserves sorting.
- Batch search keeps duplicate input rows. Report mode previews the number of distinct, valid identifiers and lets the user select the first invalid line. Ctrl+Enter opens the destination picker when the form is ready.
- Batch progress counts processed items separately from saved files. The log searches all events and displays at most 100 matching events at once.

Shared controls live in `src/renderer/components/ui`. Use `SearchBox` for clearable text filters, `IconButton` for actions with accessible names, `DeleteAction` for confirmed removal and `SectionTitle` for section headings with an optional count.

## Validation

Check home, search, results, dialogs, settings, catalogue and batch screens in light/dark modes. Inspect desktop and minimum window sizes, keyboard focus, modal Escape and reduced motion. Build a Windows portable executable and installer from the resulting sources. No backend access is needed to inspect the interface.
