# Responsive layout architecture

## Three top-level regions

Database Studio uses a device-specific composition with three top-level regions. The regions are layout boundaries, not separate feature implementations.

### Mobile

1. **Toolbar** — application identity and overflow menu. Database navigation and management commands are in the drawer, so the page does not require horizontal scrolling to reach them.
2. **Editor Area** — SQL editing controls for the database selected in the sidebar or navigation drawer.
3. **Action Area** — query results, schema/table navigation, and selected table data.

The mobile document order follows the user's primary workflow: identify the database, edit SQL, then inspect results. The toolbar remains reachable while scrolling. The drawer owns database navigation and database-level commands.

### Desktop

1. **Navigation Bar** — application identity and global commands.
2. **Sidebar** — database navigation and, in future iterations, schema/history navigation.
3. **Main Panel** — editor and action/result panes.

The desktop sidebar and the editor/action boundary are explicit splitters. Both support pointer dragging and keyboard adjustment (arrow keys, Home, End), with bounded widths and independent collapse controls. Widths and collapsed state are stored in a dedicated workbench layout preference; SQL editor content, query results, selected database, and database storage are not part of that preference.

### Tablet

At widths up to 900 CSS pixels, phones and narrow tablets use the compact composition: a toolbar with a navigation drawer, editor area, and action area. On portrait viewports at least 700 CSS pixels tall, the editor and action areas share the available height; results occupy the first action row, with schema and selected-table data side by side. SQL text and long result/table content scroll inside their own regions, avoiding page-level scrolling during ordinary use. Short viewports and an open on-screen keyboard retain natural page scrolling so controls are not compressed beyond usability. From 901 through 1119 CSS pixels, tablets and smaller laptops keep a fixed-width, independently scrolling database sidebar with no reserved splitter column. The editor sits above the action area; results occupy the full row, with schema and data side by side. At 1120 CSS pixels and above, the full resizable desktop workbench places the editor and action area side by side. This breakpoint leaves enough room for the editor, results, and the largest supported sidebar width.

## Implementation rules

- Keep database/SQL state and event handlers independent of responsive layout.
- Move existing DOM nodes between the desktop sidebar and mobile drawer; do not duplicate database controls or create competing state.
- Keep the default layout simple. Add pane resizing only when there is enough width and a real use case.
- Do not make keyboard shortcuts the only way to access an action.
- Preserve SQL text, selected database, query results, and history when crossing breakpoints.
- Use semantic region labels and ensure drawer focus/keyboard behavior remains native through `dialog`.

## Reference products

- Beekeeper Studio: focused SQL workspace and restrained visual density.
- Visual Studio Code: nested workbench regions, independently collapsible sidebars/panels, and editor-centric desktop layout.
- Supabase Studio: responsive web navigation and database-oriented workflows.

These are design references, not pixel-copy targets. Material 3 tokens and the product's Simple-is-best principle remain the visual baseline.


## Desktop pane behavior

- The main workbench is fluid within a centered 1920px maximum canvas. At common desktop widths it fills the available content width; wider displays keep a balanced centered workspace instead of stretching indefinitely.
- Explicitly size the application grid and main panel to the available content width so desktop grid items cannot shrink-wrap around their contents.
- The editor region, action splitter, and action region must remain direct sibling grid items inside `.main-area`; the SQL editor must not wrap the action region.
- Sidebar width defaults to 248px and can be resized within a bounded range.
- Saved databases that cannot currently be opened remain in the database list with a retryable warning and the actual error; they are not silently removed. Only a clearly invalid SQLite snapshot is marked for review, and its original IndexedDB record is retained. Empty result, schema, and table-data cards stay hidden until they contain useful content. Selecting a table opens its data panel; selecting it again or using the clear action closes that panel. Pane widths are adjusted with the splitters rather than permanent toggle icons. The action/results pane defaults to 42% of the main panel and can be resized independently on wide desktop screens. The full workbench starts at 1120 CSS pixels; the compact stacked layout is reserved for widths from 901 through 1119 CSS pixels.
- - Splitters use the ARIA separator pattern and support pointer dragging plus ArrowLeft / ArrowRight / Home / End keyboard commands.
- Workbench layout preferences are stored separately under `database-studio:workbench-layout:v1`.
- At widths up to 900 CSS pixels, the database sidebar moves into the navigation drawer and the editor/action flow stacks vertically.
- From 901 through 1119 CSS pixels, the database sidebar remains visible at 220px and the main panel uses a compact editor-over-actions flow. Results, schema, and table data have bounded internal scroll regions so the main workspace can stay within the viewport where content permits. Splitters are hidden; no empty splitter track is reserved.
- At 1120 CSS pixels and above, the full workbench enables independently resizable sidebar and editor/action panes. Saved widths are restored at this breakpoint.


## Mobile navigation refinements

- The mobile top app bar places a hamburger navigation button at the left, immediately beside the app title; it opens the left-edge modal drawer.
- The drawer omits a duplicate app-brand header. Database entries and file/database actions use compact list rows, not large pill buttons.
- Mobile typography and control heights are deliberately denser than desktop while retaining comfortable touch targets.


## Desktop visual hierarchy refinement

- Wide desktop keeps the SQL editor as the primary work surface and gives the action pane a bounded, independently resizable width.
- The database navigation fills the available viewport height and scrolls independently instead of growing as a floating card.
- Query results, schema navigation, and selected table data remain distinct sections in one action pane. Long result/table content scrolls within its own region to keep the editor and section headings reachable.
- The drawer uses explicit enter/exit keyframe animations and a coordinated backdrop fade. Escape/back navigation, outside tap, close button, and reduced-motion preferences remain supported.


## Responsive layout quality checks

- Tablet sidebar and main panel use a two-column grid; a hidden splitter must not leave an empty grid track.
- Tablet result, schema, and table-data panels scroll within bounded regions so long datasets do not make the editor unreachable.
- Phone action buttons wrap without horizontal page overflow; the primary SQL execution action remains full-width on narrow screens.
- On portrait phone viewports at least 700 CSS pixels tall, the editor, results, schema and selected-table data fit inside one viewport. Only the text/data regions scroll internally; short screens and keyboard-open states can scroll naturally.
- Short desktop viewports reduce editor/result heights rather than forcing the entire workbench below the fold.


## Viewport-first layout principle

- Keep the three regions visually distinct through consistent alignment, spacing, and restrained surface contrast rather than decorative borders or oversized cards.
- Prefer fitting the primary workspace into the available viewport. Long query results and table contents scroll inside their own regions; the whole page should not grow merely because a result set is long.
- Avoid page-level scrolling during ordinary phone use on sufficiently tall portrait viewports. Never promise zero scrolling for arbitrary SQL text, result sets, or very short screens: preserve access with local scrolling and natural page scrolling when height is constrained.
- Use one clear primary action and avoid duplicating controls across responsive compositions.


## SQL editor action hierarchy

- The persistent primary action is a single Run button. While a cancellable SQLite query is running, the same button changes to Stop; engines without safe cancellation show a disabled running state.
- Sample SQL insertion and CSV/JSON import are secondary editor tools and live in the editor's overflow menu. They are not displayed as peer actions beside Run.
- Query history remains available as a compact restore control below the editor.
- Query results, tables, and selected table data remain the primary inspection surfaces in the action area.
