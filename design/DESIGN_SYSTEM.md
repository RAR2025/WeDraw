# CollabDraw interface

CollabDraw is a calm SaaS workspace: neutral surfaces, indigo accents, and dense-but-breathable layouts. Theme tokens live in `apps/web/src/index.css` as CSS variables for light (`:root`) and dark (`.dark`), mapped into Tailwind through `@theme inline`. Components use the semantic Tailwind tokens only: `background`, `foreground`, `card`, `muted`, `secondary`, `border`, `primary`, `primary-foreground`, `primary-soft`, `ring`, `success`, `danger`, `warning`, and `sidebar`.

## Themes

- Default to the system preference; the choice persists in `localStorage` under `collabdraw-theme`.
- Users can switch Light, Dark, or System in Account settings or toggle light/dark from the top bar and editor.
- An inline bootstrap script applies the stored theme before React loads to avoid a flash.

## Type and spacing

- System sans stack. Headings are semibold with tight tracking: `text-2xl`/`text-3xl` for page titles, `text-base` for sections, `text-sm` for body and controls. Avoid display sizes in product UI.
- Spacing follows a 4/6/8/10 rhythm. Cards and panels use `rounded-xl`, dialogs `rounded-2xl`, and controls `rounded-lg`. Primary controls keep a 44 px minimum height.

## Components

- `Button` variants: default, outline, ghost, secondary, and danger; sizes default, small, large, icon, and icon-small.
- Dialogs are native `<dialog>` elements opened with `showModal()` for built-in focus trapping, labelled by their heading, closable with Escape or the backdrop, and styled with `::backdrop`.
- Dropdown menus follow the ARIA menu pattern: arrow keys, Home/End, Escape returns focus to the trigger, and pointer-outside closes.
- Use Lucide icons only. Icon-only controls need an `aria-label`; disabled controls state a reason.
- Every data view provides a loading skeleton, an empty state, and an error state with retry.
- Toasts announce through `aria-live`; errors use `role="alert"`.

## Canvas

- The canvas is a dot grid on the `background` token. Elements use the `primary` token family for stroke and default fill, with `warning` for starred favourites.
- Selection is a dashed `primary` outline with eight square resize handles and a circular rotation handle. Handle sizes are divided by the viewport scale so they stay constant on screen.
- The tool rail and zoom controls are `card` surfaces with `border` outlines. The contextual properties panel uses the same surface and shows defaults when nothing is selected.
- Unavailable canvas actions are disabled with an explanation; active tools expose `aria-pressed`.

## Layout

- The app shell pairs a 256 px sidebar on large screens (a modal drawer below) with a sticky top bar containing the theme toggle and profile menu.
- The dashboard is a max-width column with sectioned board grids; the board editor is a full-height surface with a header, tool rail, canvas, and status bar.
- Auth screens use a single form column with explicit field labels, a visible focus ring, and alerts for errors.
