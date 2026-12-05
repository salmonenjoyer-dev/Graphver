# Graphver website improvements

**Date:** 2026-12-05  
**Scope:** research only; no application changes proposed here require accounts, telemetry, AI, cloud projects, or a Graphver backend.

## Executive summary

Graphver already has a distinctive, coherent workbench. The Brass & Ink direction in [issue #2](https://github.com/salmonenjoyer-dev/Graphver/issues/2) is substantially present in the current code and screenshots, so another visual redesign is not the priority. The highest-value work is to make the existing studio dependable and complete:

1. **Protect work before adding features.** Unsaved source exists only in React state, examples and saved documents replace it without a dirty guard, and the 41st saved document silently evicts the oldest. Recoverable drafts, explicit retention behavior, backup/restore, and delete undo would remove the largest trust risks.
2. **Make the core workflow work on narrow screens.** Below 480px, Share is hidden and there is no other touch path. Monaco's own documentation says mobile browsers are unsupported, so Graphver should offer a simple accessible text editor and a clearer source/drawing mode rather than treating a smaller Monaco instance as a complete mobile solution.
3. **Make every output understandable and every render bounded.** Rendered diagrams need short and long text alternatives. Remote requests need cancellation, timeouts, and response limits; obsolete local renders need the same product-level cancellation semantics even when computation itself cannot be interrupted.
4. **Reduce unnecessary startup and embed cost.** A local production build produced a 5,974.19 kB main JavaScript file (1,696.01 kB gzip). This is a build-size measurement, not a runtime benchmark. Lazy engine boundaries and a lightweight read-only share/embed view are the most relevant next steps.
5. **Finish existing workflows rather than broaden scope.** Local source open/download, task-oriented syntax help, honest conversion notes, and complete menu keyboard behavior will help more users than another renderer or visual theme.

## Method and evidence standard

This review inspected the current repository, [issue #2](https://github.com/salmonenjoyer-dev/Graphver/issues/2), the checked-in dark/light/narrow screenshots, unit tests, and Playwright scripts. It did **not** run a browser, use a screen reader, measure runtime responsiveness, or test physical touch devices. Screenshot observations are visual review only. `pnpm test:unit` was run during this research: **9 files, 71 tests passed**. A production build run during the research passed and emitted the bundle sizes quoted above; [vite.config.ts](../../vite.config.ts#L6-L9) explains the non-default 4,000 kB warning threshold.

Claims are labeled **Verified** for code/test/build facts, **Inferred** for likely user impact, and **Proposal** for recommended changes. External guidance was inspected directly from W3C/WAI, MDN, Monaco, Mermaid, React, and Vite documentation.

## Current-state evidence

| Area | Verified evidence | Product implication (inference) |
|---|---|---|
| Draft lifecycle | Source, format, name, and active ID initialize in component state; boot restores shared links but no draft ([App.tsx](../../src/App.tsx#L30-L46), [App.tsx](../../src/App.tsx#L119-L141)). | Reload or accidental navigation can discard current work. |
| Destructive replacements | `pickExample`, `startExample`, and `openDoc` replace source without checking `documentDirty` ([App.tsx](../../src/App.tsx#L306-L341), [App.tsx](../../src/App.tsx#L382-L398)). | Exploration can destroy an unsaved diagram. |
| Retention and deletion | Saves are truncated with `next.slice(0, 40)` ([storage.ts](../../src/lib/storage.ts#L100-L106)); deletion is immediate ([LibraryPanel.tsx](../../src/components/LibraryPanel.tsx#L84-L101)). | The 41st save can remove data without notice; a mistaken delete has no recovery path. |
| Storage resilience | Reads/writes are guarded and save failure is surfaced ([storage.ts](../../src/lib/storage.ts#L22-L40), [App.tsx](../../src/App.tsx#L343-L379)); Web Locks are used when available ([storage.ts](../../src/lib/storage.ts#L84-L98)). | The foundation is good; durability and user-visible retention are the gaps, not basic exception handling. |
| Narrow-screen sharing | Share carries `data-hide="narrow"` ([App.tsx](../../src/App.tsx#L590-L599)), hidden below 480px ([styles.css](../../src/styles.css#L1822-L1825)). The other share action is a keyboard shortcut ([App.tsx](../../src/App.tsx#L495-L529)). | A touch-only phone user cannot discover or invoke sharing. |
| Narrow-screen editor | The bench stacks below 900px ([styles.css](../../src/styles.css#L1739-L1788)), but always mounts Monaco ([App.tsx](../../src/App.tsx#L645-L655), [EditorPane.tsx](../../src/components/EditorPane.tsx#L30-L63)). | Layout adaptation alone does not establish a supported mobile editing experience. |
| Diagram alternatives | SVG is inserted into a shadow root with presentation CSS, but Graphver adds no name, description, or adjacent long description ([DiagramFrame.tsx](../../src/components/DiagramFrame.tsx#L40-L73)). Mermaid starters do not use `accTitle` or `accDescr` ([formats.ts](../../src/lib/formats.ts#L18-L26)). | The visual result may have little or no useful equivalent for assistive technology. |
| Render lifecycle | A 260ms debounce and sequence number reject stale results ([App.tsx](../../src/App.tsx#L205-L252)), but PlantUML `fetch` has no abort signal or timeout and reads the entire body ([plantuml.ts](../../src/lib/engines/plantuml.ts#L137-L172)). | Obsolete work can continue consuming network/CPU; a stalled or oversized response has no application bound. |
| Loading | Monaco and five workers are eagerly imported ([editor.ts](../../src/lib/editor.ts#L1-L16)); Mermaid and Graphviz are eagerly imported through the dispatcher ([engines/index.ts](../../src/lib/engines/index.ts#L1-L7)). The measured main JS is 5,974.19 kB minified / 1,696.01 kB gzip. | Users download code for engines and language services they may never use; embeds pay for the full studio. |
| Menus | The 12-option format list has no type-ahead and visual group labels are `role="presentation"` rather than named option groups ([FormatMenu.tsx](../../src/components/FormatMenu.tsx#L53-L75), [FormatMenu.tsx](../../src/components/FormatMenu.tsx#L93-L139)). | Keyboard operation exists, but discovery and screen-reader grouping can be better aligned with APG. |
| Existing test coverage | Browser scripts cover all formats, basic sharing/saving, errors, exports, shortcuts, and horizontal overflow at 390px ([e2e.mjs](../../scripts/e2e.mjs#L48-L138), [visual.mjs](../../scripts/visual.mjs#L72-L87)). | There are no checks for 320px reflow, touch sharing, draft recovery, 40+ documents, menu type-ahead, or accessible SVG names. |
| Visual system | Brass & Ink tokens, both themes, reduced motion, stable stale rendering, and labelled zoom are already implemented ([styles.css](../../src/styles.css#L20-L74), [styles.css](../../src/styles.css#L1832-L1840), [PreviewPane.tsx](../../src/components/PreviewPane.tsx#L67-L98)). | Preserve this identity. Fix workflow and accessibility gaps rather than restyling healthy surfaces. |

## Priority roadmap

Effort is relative: **S** up to roughly a day, **M** several days, **L** a larger cross-cutting change. These are planning bands, not delivery estimates.

| # | Recommendation | User value | Risk if unchanged | Effort | Phase |
|---|---|---|---|---|---|
| 1 | Recover drafts and guard replacements | Very high | Data loss | M | Now |
| 2 | Make library retention, deletion, and backup trustworthy | Very high | Data loss | M | Now |
| 3 | Restore mobile sharing and add a supported narrow editor | Very high | Core workflow unavailable | M | Now |
| 4 | Provide accessible names and long descriptions for diagrams | High | Excludes users | M | Next |
| 5 | Bound and cancel rendering work | High | Hangs, waste, stale work | M | Next |
| 6 | Split engines and create a lightweight share/embed view | High | Avoidable transfer/complexity | M-L | Next |
| 7 | Complete menu semantics and calm status announcements | High | Keyboard/AT friction | S-M | Next |
| 8 | Add local source open/download | High | Incomplete file workflow | S-M | Next |
| 9 | Turn examples into task-oriented, honest onboarding | Medium-high | Abandonment/misuse | S-M | Later |
| 10 | Make share/embed failure and privacy behavior explicit | Medium-high | Silent wrong content | M | Later, with #6 |

## Recommendations

### 1. Recover drafts and guard every source-replacing action

**Verified:** only explicit Library saves persist current source. Shared-link boot is the sole source-restoration path, and example/document actions replace text without a dirty check. **Proposal:** maintain one debounced, versioned **recovery draft** containing source, format, code language, name, active document ID, and timestamp. Keep it distinct from an explicitly saved document: after reload say “Recovered unsaved changes,” not “Saved.” Before examples, another document, file open, or a new shared link replaces dirty source, offer a small choice to recover/continue, save first, or discard. Do not add a routine `beforeunload` prompt when the recovery write succeeded; reserve navigation warnings for actual persistence failure.

Use the existing storage error pattern, but make recovery failure persistent and visible rather than a 2.6-second toast. Define cross-tab behavior: a newer draft should not silently overwrite an actively edited older tab.

**Acceptance criteria**

- Editing every supported format, reloading, and returning restores the exact source and editor metadata with “recovered” status.
- Every source-replacing path, including malformed/new share links after implementation of #10, is covered by the same dirty-transition function.
- Storage denial/quota leaves source intact and shows a durable “not recoverable after closing” warning with download-source fallback (#8).
- Tests cover reload, dirty example open, dirty saved-document open, storage failure, and two tabs.

**Touchpoints:** [App.tsx](../../src/App.tsx), [storage.ts](../../src/lib/storage.ts), [LibraryPanel.tsx](../../src/components/LibraryPanel.tsx), Playwright scripts. **Dependency:** #8 provides the emergency export fallback.

### 2. Make retention, deletion, and backup trustworthy

**Verified:** Graphver silently keeps only 40 documents and immediately deletes on click. MDN explains that origin data is best-effort by default and Web Storage is limited to 5 MiB local storage per origin; [`navigator.storage.persist()`](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist) may reduce eviction but can be denied ([storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). **Proposal:** never evict silently. Either retain until a measured storage policy is reached or require an explicit choice when a documented count/size limit is hit. Add delete undo with the deleted object retained in memory until the undo window closes. Add versioned JSON backup/restore for the whole library, with schema validation, file-size limits, and an explicit merge versus replace choice.

An optional “ask browser to protect local data” action may call `persist()`, but the UI must report the returned result and still recommend backups. Do not describe localStorage as permanent, synchronized, or available across origins/profiles.

**Acceptance criteria**

- Saving document 41 cannot remove any existing document without a named, informed user decision.
- Delete offers working undo and restores the same ID/content; active-document state remains coherent.
- A backup round trip preserves all fields and current format/language; malformed or oversized imports fail without changing existing data.
- Merge ID collisions and replace confirmation are tested; persistence denial is reported accurately.

**Touchpoints:** [storage.ts](../../src/lib/storage.ts), [LibraryPanel.tsx](../../src/components/LibraryPanel.tsx), new backup module/tests, [App.tsx](../../src/App.tsx). **Dependency:** uses the File API approach in #8.

### 3. Restore mobile sharing and add a supported narrow-screen editor

**Verified:** Share is deliberately removed below 480px. Monaco's [official FAQ](https://github.com/microsoft/monaco-editor#faq) answers “Is the editor supported in mobile browsers or mobile web app frameworks?” with “No.” The existing mobile test checks only document-level horizontal overflow at 390px. **Proposal:** keep Share visible in the rail or move it into an always-available actions menu. At narrow/coarse-pointer sizes, default to a labelled native `<textarea>` with the same value/change contract as `EditorPane`, retaining Monaco as an opt-in desktop-class mode. This loses syntax coloring temporarily but preserves the product's actual workflow. Add a Source / Drawing switch or a clearly usable stacked mode so the drawing is not pushed below a large editing surface.

The narrow screenshot shows fit-to-sheet output becoming very small. Add explicit **Fit** and **Actual size** states and keyboard/button panning or a full-screen drawing view; avoid claiming “100%” means intrinsic SVG size when it currently multiplies fit scale ([DiagramFrame.tsx](../../src/components/DiagramFrame.tsx#L75-L88)). WCAG 2.2's [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) requires 24×24 CSS px or qualifying spacing; retain at least that, preferably larger for primary touch actions, rather than hiding actions to make the rail fit.

**Acceptance criteria**

- At 320, 390, and 430 CSS px, touch users can create, edit, render, save, share, export, change format, and open settings without a hardware keyboard.
- The native editor supports labels, selection, paste, undo, and text zoom; switching editor modes preserves source, cursor where feasible, and recovery state.
- No two-dimensional page scrolling at 320px / 400% zoom; drawing-only canvas scrolling is permitted and clearly bounded.
- Automated checks assert Share visibility and all critical target bounds; physical-device testing is recorded separately before claiming mobile support.

**Touchpoints:** [App.tsx](../../src/App.tsx), [EditorPane.tsx](../../src/components/EditorPane.tsx), [DiagramFrame.tsx](../../src/components/DiagramFrame.tsx), [styles.css](../../src/styles.css), [visual.mjs](../../scripts/visual.mjs). **Dependency:** draft recovery (#1) makes mode switching safe.

### 4. Give diagrams equivalent short and long text alternatives

**Verified:** Graphver adds no diagram name or description around shadow-hosted SVG. W3C [WCAG 2.2 SC 1.1.1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html) explicitly includes charts and diagrams; WAI's [complex images tutorial](https://www.w3.org/WAI/tutorials/images/complex/) recommends a short identifier plus a long description of essential information. Mermaid already supports [`accTitle` and `accDescr`](https://mermaid.js.org/config/accessibility.html), which generate `<title>`, `<desc>`, and ARIA associations.

**Proposal:** use document title/format for a concise accessible name and add an optional author-written plain-text description to saved/shared metadata. Expose it adjacent to the drawing through a “Description and source” disclosure, not only via `aria-describedby`, because WAI notes that structured content is flattened through that attribute. For derived formats, generate a reliable structured outline only where converter semantics are known; do not label raw source alone as an equivalent description and do not invent AI descriptions. Add `accTitle`/`accDescr` to Mermaid examples and teach them in onboarding. Ensure title/description survive sanitization and SVG export across all engines, with equivalent host semantics for Graphviz and PlantUML.

**Acceptance criteria**

- Every current drawing has a non-empty, accurate accessible name and an operable adjacent route to its long description/source.
- Mermaid author-provided accessibility fields survive preview and export; missing fields receive useful Graphver metadata without overwriting author content.
- Keyboard and at least one real screen-reader pass verify the disclosure, SVG naming, and updates after a new render.
- Sanitizer tests cover safe title/description content and malicious payloads.

**Touchpoints:** [DiagramFrame.tsx](../../src/components/DiagramFrame.tsx), [PreviewPane.tsx](../../src/components/PreviewPane.tsx), [types.ts](../../src/lib/types.ts), [formats.ts](../../src/lib/formats.ts), [sanitize.ts](../../src/lib/sanitize.ts), [share.ts](../../src/lib/share.ts), exports/tests.

### 5. Bound rendering time, network work, and response size

**Verified:** the sequence counter prevents stale React updates but does not cancel underlying work. PlantUML has neither timeout nor abort signal and calls `response.text()` without a byte cap. **Proposal:** pass an `AbortSignal` through `renderDiagram`; abort the previous remote request whenever identity changes, consent is withdrawn, or the component unmounts. Combine cancellation with a documented timeout using [`AbortSignal.timeout` / `AbortSignal.any`](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static), with a controller fallback where needed. Stream [`Response.body`](https://developer.mozilla.org/en-US/docs/Web/API/Response/body) and stop at a conservative SVG byte limit, checking expected content type without relying on it alone. Keep sanitization.

Classify abort separately from failure so a user typing does not see flashing obsolete errors. Add explicit retry for genuine network/timeout failures. Establish source and generated-diagram guardrails with actionable messages; large-tree truncation already demonstrates the right honest pattern. Do not move Mermaid into a worker blindly: its DOM integration makes that architectural work nontrivial. Profile first, then isolate Graphviz/conversion work if measurements justify it.

**Acceptance criteria**

- Rapid edits produce at most one current PlantUML request; superseded requests are aborted and never announce errors.
- Timeout, offline, non-SVG, wrong status, and over-limit bodies retain source and show a stable retry action.
- Body streaming tests prove reading stops at the limit; cleanup removes abort listeners.
- A slow local engine cannot mislabel a stale result as current, and any new worker path has termination/cancellation tests.

**Touchpoints:** [App.tsx](../../src/App.tsx), [engines/index.ts](../../src/lib/engines/index.ts), [plantuml.ts](../../src/lib/engines/plantuml.ts), [graphviz.ts](../../src/lib/engines/graphviz.ts), engine tests and interaction tests.

### 6. Split engine loading and ship a lightweight read-only share/embed view

**Verified:** eager imports put Monaco, all configured workers, Mermaid, Graphviz, and converters on the main module graph. The local build's 1,696.01 kB gzip main file is a transfer-size signal, not proof of a particular load time. Vite documents [chunking strategy and load-error handling](https://vite.dev/guide/build.html#chunking-strategy), while React's [`lazy`](https://react.dev/reference/react/lazy) supports component-level code splitting.

**Proposal:** dynamically import the selected renderer and Monaco boundary; load Graphviz only for DOT, Mermaid only when needed, and language workers only for languages that need them. Keep a lightweight initial shell and actionable chunk-load error/retry, including deployment-stale chunk handling through Vite's `vite:preloadError`. More importantly, make share/embed boot a read-only view that decodes and renders the selected diagram without Monaco, Library, Settings, or local draft writes. Offer “Open in studio” as an explicit transition.

**Acceptance criteria**

- Build manifests show Graphviz and unused language workers absent from initial Mermaid and read-only embed requests; embed never downloads Monaco.
- A cold share link renders correctly after a reload and supports export, description, and Open in studio.
- Failed dynamic imports produce retry UI, never a blank sheet or source loss.
- Record old/new compressed sizes per route, then measure real-browser loading before claiming a runtime percentage improvement.

**Touchpoints:** [App.tsx](../../src/App.tsx), [editor.ts](../../src/lib/editor.ts), [engines/index.ts](../../src/lib/engines/index.ts), [EditorPane.tsx](../../src/components/EditorPane.tsx), [share.ts](../../src/lib/share.ts), [vite.config.ts](../../vite.config.ts), build/e2e scripts. **Dependency:** coordinate route/view semantics with #10.

### 7. Complete custom widget semantics and reduce announcement noise

**Verified:** format grouping is visual only and there is no type-ahead despite 12 options. WAI APG [listbox guidance](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) recommends type-ahead for lists over seven options and named `role="group"` containers for grouped options. APG [menu guidance](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/) describes Tab closing menus and focus returning appropriately. Existing dialogs already trap/restore focus ([useDialogFocus.ts](../../src/lib/useDialogFocus.ts#L11-L50)); preserve that strength.

**Proposal:** implement type-ahead, named groups, and a single documented focus model for FormatMenu; align ExportMenu's Tab/Escape/focus behavior with APG. Prefer native controls where they provide equivalent design and workflow. Consolidate render feedback into one polite, atomic status region: current code exposes changing status text, zoom, rendering text, alerts, and toast regions separately ([PreviewPane.tsx](../../src/components/PreviewPane.tsx#L77-L89), [StatusBar.tsx](../../src/components/StatusBar.tsx#L65-L79)). W3C's [status-message guidance](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) warns that live regions can become too chatty. Announce completion/failure once, not every transient keystroke.

**Acceptance criteria**

- Typing “sql” and repeated initials navigates format options predictably; group names and option positions are announced in a manual screen-reader pass.
- Enter/Space/arrows/Home/End/Escape/Tab and focus restoration pass keyboard tests for both custom popovers.
- A typing/render cycle produces one useful polite completion or error announcement; no assertive render loop occurs.
- Add automated accessibility checks, but retain manual AT verification because automation cannot prove announcement quality.

**Touchpoints:** [FormatMenu.tsx](../../src/components/FormatMenu.tsx), [ExportMenu.tsx](../../src/components/ExportMenu.tsx), [PreviewPane.tsx](../../src/components/PreviewPane.tsx), [StatusBar.tsx](../../src/components/StatusBar.tsx), interaction tests.

### 8. Add local source open and download, not cloud projects

**Verified:** the export menu offers PNG/SVG/copy only ([ExportMenu.tsx](../../src/components/ExportMenu.tsx#L84-L106)); source otherwise lives in the editor, share URL, or localStorage. **Proposal:** add Open source and Download source using the existing extension map. MDN documents local selection with [`<input type="file">`](https://developer.mozilla.org/en-US/docs/Web/API/File_API/Using_files_from_web_applications), requiring no upload or backend. Validate extension and UTF-8 text conservatively, but allow explicit format override because extensions are hints. Reuse the dirty guard from #1. Download the original source, not generated Mermaid; optionally expose generated Mermaid separately and label it as derived.

**Acceptance criteria**

- Every format can round-trip a local text file with exact source bytes after decoding/encoding, correct format/language, and a useful filename.
- Opening a file over dirty work invokes the shared guard; cancelling leaves the editor untouched.
- Binary/oversized files fail clearly without network requests or data loss; drag/drop is optional enhancement, never the only path.
- Source download remains available when preview/render/export SVG fails.

**Touchpoints:** [ExportMenu.tsx](../../src/components/ExportMenu.tsx), [App.tsx](../../src/App.tsx), [formats.ts](../../src/lib/formats.ts), a small local-file module and browser tests. **Dependency:** #1; backup UI in #2 can share file helpers.

### 9. Turn the Library into task-oriented, honest onboarding

**Verified:** the Library auto-opens only when there are no saved documents and lists examples with short blurbs ([App.tsx](../../src/App.tsx#L39-L43), [LibraryPanel.tsx](../../src/components/LibraryPanel.tsx#L79-L121)). The format registry contains useful `hint` strings, but no TSX renders them. README honestly calls code conversion heuristic ([README.md](../../README.md#L45-L47)), while conversion notes are tiny footer text in the sheet ([PreviewPane.tsx](../../src/components/PreviewPane.tsx#L157-L159), [styles.css](../../src/styles.css#L843-L853)).

**Proposal:** add a dismissible “Make your first drawing” example with three tasks: edit a labelled node, fix an error using Go to line, then share/export. Show each selected format's existing hint and a direct official syntax link in the Library/format sheet. Surface truncation, skipped constructs, and derived-line limitations beside the drawing in readable text, not only the README or 9.5px notes. Use Mermaid's accessible example fields from #4. Keep first-run guidance inline and dismissible; no product tour that blocks the bench.

**Acceptance criteria**

- A new user can reach a rendered example, official syntax documentation, local/remote renderer disclosure, and conversion limitations in at most two interactions.
- Every derived example states what the conversion is for and any actual skipped/truncated content for that example.
- Dismissal is remembered locally without telemetry; Library remains usable when storage is denied.
- Accessibility fields introduced in #4 appear in examples and help text.

**Touchpoints:** [LibraryPanel.tsx](../../src/components/LibraryPanel.tsx), [FormatMenu.tsx](../../src/components/FormatMenu.tsx), [PreviewPane.tsx](../../src/components/PreviewPane.tsx), [formats.ts](../../src/lib/formats.ts), [styles.css](../../src/styles.css).

### 10. Make share/embed failures and disclosure explicit

**Verified:** links encode the complete source into `#d=…` and clear valid fragments after loading ([share.ts](../../src/lib/share.ts#L90-L114)). MDN confirms a [URI fragment is not sent to the server in the resource request](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment). The dialog already warns that anyone with the link can read it and flags links over 7,000 characters ([ShareDialog.tsx](../../src/components/ShareDialog.tsx#L67-L130)). However, invalid decoding returns `null`, and boot silently continues with the default starter ([share.ts](../../src/lib/share.ts#L70-L87), [App.tsx](../../src/App.tsx#L121-L137)). Embeds currently load the full studio iframe.

**Proposal:** distinguish “no share payload” from “payload present but invalid/unsupported/too large.” Never substitute an unrelated starter while implying success; show a blocking, accessible error with source untouched and options to return home or request a new link. Preserve the existing source-disclosure warning and offer SVG/PNG/source fallback before copying an unusually long URL. Do not claim a universal safe URL length; test actual target channels. With #6, generate embed code for the read-only view and add `referrerpolicy="no-referrer"`; evaluate sandboxing only after testing PlantUML/CORS and required export behavior.

**Acceptance criteria**

- Corrupt, wrong-version, unsupported compression, and over-limit payloads each show a specific safe error, never the default diagram as false success.
- Valid old links still open; current-source link round trips pass in compressed and uncompressed modes.
- Embed uses the lightweight view, identifies Graphver and the diagram, and performs no local draft/library writes.
- Long-link fallback remains operable when clipboard permission fails and no network request contains the fragment payload.

**Touchpoints:** [share.ts](../../src/lib/share.ts), [App.tsx](../../src/App.tsx), [ShareDialog.tsx](../../src/components/ShareDialog.tsx), read-only view from #6, share/e2e tests.

## Phasing and verification

**Phase 0, trust and mobile parity:** #1–#3. Ship recovery and backup semantics before broadening usage. Expand tests beyond horizontal overflow to actual task completion at narrow sizes.

**Phase 1, inclusive and resilient core:** #4–#8. Land accessible output and request bounds before promoting embeds. Use build manifests for #6 and real-browser profiles before and after; do not substitute bundle size for UX measurement.

**Phase 2, comprehension and polish:** #9–#10. Reuse the new description metadata and read-only view rather than creating parallel onboarding/share state models.

Every phase should retain the existing 71 unit tests, extend Playwright for the listed acceptance cases, review dark/light/narrow screenshots, and include manual keyboard and screen-reader passes. Runtime responsiveness, touch editing, and screen-reader announcement quality remain **unmeasured in this report**.

## Do not do

- **Do not add accounts, cloud libraries, collaboration, AI descriptions, analytics, or a share backend.** They conflict with Graphver's explicit static, private scope; local drafts, files, and URL fragments address the evidenced needs.
- **Do not reopen Brass & Ink as a wholesale redesign.** Issue #2's palette, title block, reduced motion, and hierarchy are already present. Change visuals to fix mobile actions, readable notes, focus, or zoom semantics.
- **Do not auto-save every keystroke synchronously or silently call persistent storage “safe.”** Debounce drafts, handle quota, report browser decisions, and provide portable backups.
- **Do not hide essential actions to solve responsive overflow, disable pinch zoom, or depend on hover.** Share below 480px is the concrete counterexample.
- **Do not mark decorative or generated SVG as accessible merely because it contains text nodes, and do not generate descriptions with AI.** Provide author/control metadata and honest structured alternatives.
- **Do not add workers indiscriminately or preload every engine “for performance.”** Profile, split by actual task, and preserve cancellation. Bundle measurements alone do not prove responsiveness.
- **Do not put source in query parameters or remote shortening services.** Fragments avoid resource-request transmission; third-party shorteners would create an unnecessary disclosure channel.
- **Do not add modal confirmations for every reversible action.** Prefer draft recovery and delete undo; reserve blocking choices for irreversible replacement or restore.

## Primary sources

- W3C WAI: [WCAG 2.2 Non-text Content](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html), [Complex Images Tutorial](https://www.w3.org/WAI/tutorials/images/complex/), [ARIA APG Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/), [ARIA APG Menu and Menubar](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/), [Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
- MDN: [Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [StorageManager.persist()](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist), [localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage), [URI fragments](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment), [AbortSignal.timeout()](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static), [Response.body](https://developer.mozilla.org/en-US/docs/Web/API/Response/body), [Using files from web applications](https://developer.mozilla.org/en-US/docs/Web/API/File_API/Using_files_from_web_applications).
- Official project documentation: [Monaco Editor README/FAQ](https://github.com/microsoft/monaco-editor#faq), [Mermaid Accessibility Options](https://mermaid.js.org/config/accessibility.html), [React lazy](https://react.dev/reference/react/lazy), [Vite production build and chunking](https://vite.dev/guide/build.html#chunking-strategy).
