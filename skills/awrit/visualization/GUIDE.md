# Visual explanations with Awrit

Use when a sketch, diagram, chart, idea or interactive artifact would materially improve the answer, even without an explicit drawing request. Prefer text when a visual adds little. Respect the user's permission to open a viewer; do not silently install dependencies or publish anything.

## Choose the smallest useful format

- Relationships, architecture or process: clear SVG/HTML diagrams with labelled connections.
- Quantities: charts from real data; distinguish illustrative values from measurements.
- Interfaces: accessible HTML or the project's existing UI framework.
- Physical mechanisms or technical metaphors: the bundled Anatomy isometric kit. Read `{{ROOT}}/anatomy/references/craft.md` and `references/kit.md` only when needed. Do not force ordinary diagrams into isometric machines.
- Start static. Add interaction only when it explains something. Include labels, keyboard-operable controls, readable readouts, responsive layout and reduced-motion support. Never add music.

## Create → show → inspect → revise

1. Keep source and output in a sensible project directory. Default to self-contained HTML/SVG without remote fonts, CDNs or a new server. For React, use the project's existing dev server. Do not overwrite unrelated files.
2. For an Anatomy figure, Node.js 20.10+ runs the kit without npm dependencies. Copy the needed kit and helper files into the artifact's source directory so rebuilding does not depend on this Awrit installation. Bundled kit: `{{ROOT}}/anatomy/kit/iso-kit.mjs`; inlining helper: `{{ROOT}}/anatomy/scripts/inline-kit.mjs`. Keep their relative layout. Runnable starting example: `{{ROOT}}/anatomy/examples/dial-indicator/build.mjs`. Copy that example plus kit/scripts/LICENSE before adapting it (if copied from a read-only store such as Nix, run `chmod -R u+w` on the copied directory), then run `{{RUNTIME}} examples/dial-indicator/build.mjs`; this is Awrit's own JavaScript runtime, so no separate `node` command is required. It is also available for your custom build scripts. For portable handoff, document `node examples/dial-indicator/build.mjs` (or Bun) rather than this installation-specific runtime path; `--light` creates the light version. Do not modify the installed bundle.
3. Open the output with `awrit show /absolute/path/figure.html --mode split --json`. If a viewer already exists, reuse it: navigate its current tab with `awrit tool navigate '{"url":"file:///absolute/path/figure.html"}'`. Read tool schemas before calling them. Do not leave extra panes.
4. Verify the actual displayed target with `awrit tool page`, then inspect `awrit tool snapshot`, `text` and `console`. Exercise controls using real click/key tools. A launch receipt or dispatched input is not proof the visual works.
5. Capture with `awrit capture --json`. Inspect the returned imagePath, or give it to a vision-capable reviewer. Never claim visual verification without inspecting a capture. Validate labels, clipping, contrast and small-screen layout. Check a meaningful interaction state, not just the initial frame.
6. Give editable SVG mechanisms stable `data-part` groups (for example `g[data-part="carriage"]`), plus accessible names where useful. Awrit's design mode selects named SVG parts and includes their selector, name and bounds in feedback; ↑ selects a larger ancestor. This identifies the generated DOM part, not an automatically proven source-line mapping. Keep a clear correspondence between these names and build-source functions. Canvas/WebGL internals have no selectable DOM parts: use region notes and an SVG/HTML overlay when individual part feedback matters.
7. Invite feedback using the viewer's configured Feedback key (normal `awrit context` reports it). On a revision, update the same artifact and reload/navigate the same tab; verify the changed text or state and recapture. If pointer dragging is required but unavailable in `awrit tool list`, use the hands-on overlay or report that automation gap; synthetic DOM events are not proof of real pointer input.
8. Report the artifact path, what it explains, and what was actually verified. Preserve portable source/output; no upload or community publishing without a separate explicit request.

## Deeper verification (only for the chosen technique)

Anatomy's original detailed guide is `{{ROOT}}/anatomy/SKILL.md`; it describes additional examples and publishing that are not bundled here. This distribution includes the dial-indicator example only. Treat its extensive illustration workflow as optional specialist guidance, not a requirement for a quick diagram.

For geometry/shaders use the kit's `anatomy/kit/audit.mjs` and `anatomy/references/verify.md`. Standalone Chrome capture/drive/print helpers are not bundled: some upstream launch flags bypass sandboxing. Use Awrit's capture and interaction tools for browser checks; do not disable sandboxing or GPU. Run applicable geometry checks, test reduced motion and SVG fallback when adding WebGL, and distinguish geometry evidence from the visible Awrit result.

Keep full-viewport backgrounds consistent; make essential labels readable in a narrow split (at least 14px), avoid hover-only controls, expose keyboard hints, and keep manual selections stable until the user changes them. Explain illustrative units. Check both the artifact capture and the actual terminal presentation before handoff.

The Anatomy kit is MIT licensed: `{{ROOT}}/anatomy/LICENSE`. Retain its license with redistributed kit/source. Provenance and bundled scope: `{{ROOT}}/SOURCE.md`.
