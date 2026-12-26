---
name: lumek
description: Create and show visual explanations, sketches, diagrams and interactive artifacts beside a terminal conversation using Lumek. Use when a visual would help explain an idea, or to preview images, web pages and Android screens after the user has opted in.
---
<!-- lumek-managed: skill v1 -->

# lumek visual previews

Use the `lumek` CLI to show visuals. Check what works before promising anything.

## Check first

- `lumek capabilities --json` reports what was *detected* in the current terminal. Detected is not verified; if a step fails, say so.
- `lumek context` (session start hook) prints guidance for the current session. Trust it over this file.

## Visual explanations

When `lumek context` directs proactive use, run `lumek context --visualize` without waiting to be asked whenever a visual would clarify the answer. When it says only when asked, wait for the user. Prefer text when sufficient; respect permission to open a viewer. Create portable HTML/SVG, inspect the actual result, and reuse the artifact and viewer for revisions. Detailed kit instructions stay out of normal session context.

## Commands

Current:

- `lumek capabilities [--json]`
- `lumek capture [TARGET] [--comment TEXT] [--region X,Y,W,H] --json` saves an immutable PNG and returns a `marker`; put it on its own line (Claude with lumek-chat renders it inline). Capture again after acting. For a device, use `lumek device screenshot NAME --out FILE`.
- `lumek overlay [TARGET] --json` opens the live view over the chat; the user presses Escape to return. `lumek overlay close` / `lumek overlay status`. Live devices open with `lumek device view NAME`.
- `lumek show TARGET [--mode split|tab] [--json]` opens a Kitty split or tab without taking focus. Needs Kitty remote control; the user must have enabled it. Never enable it yourself and never edit Kitty config.
- `lumek show TARGET --text "Notes" --mode companion [--columns 45:55] [--layout text-left|media-left]` renders notes beside an image, video, or framed web page in one Lumek window. `lumek device view NAME` opens a live Android screen. Narrow viewports stack vertically; sites may refuse framing.
- When the user has loaded `plugins/lumek-chat` with `claude --plugin-dir PATH`, a standalone `![lumek:caption](/absolute/path.png)` marker renders a static PNG beside reply text in the native terminal transcript. This requires the mod; the discovery hook alone does not enable it. PNGs must be regular files, at most 16 MiB, without sensitive paths or traversal. Prepared recordings play via the `lumek_video` tool or `/lumek-video`.

Other commands (check installed help and reported capability limitations):

- `lumek snapshot TARGET --out FILE.png` writes a static PNG. Use it when no preview pane is available and report the file path.
- `lumek show IMAGE --mode inline` draws in the terminal only when the session owns the TTY. Agent TUIs that capture or redraw output cannot display inline graphics, so do not use it from them and do not try to write to the terminal device directly.

## Rules

- A successful show receipt reports launched, not page-ready; verify visible content before claiming it was shown.
- Inline requires LUMEK_TERMINAL_OWNER=shell in an owned plain shell; never set it to bypass a harness-owned TUI. In that shell only, `lumek show IMAGE --mode inline --text "Notes" --columns 40:40` renders text beside a static image.
- Ask before opening new panes or tabs if the user did not request a preview.
- This setup was installed by the user via `lumek setup agents --claude`; remove with `--uninstall`.
