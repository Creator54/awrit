import { BIN } from '../bin';
import type { PresentationCommand } from './args';
import { HARNESSES } from './contextGuidance';

export function presentationHelp(command: PresentationCommand): string {
  const usage: Record<PresentationCommand, string> = {
    capabilities: `${BIN} capabilities [--json]`,
    context: `${BIN} context [--claude] [--hook] [--harness NAME] [--browsing useful|always|asked] [--json]\n  ${BIN} context --visualize [--json]`,
    show: `${BIN} show TARGET [--mode MODE] [--width CELLS] [--height CELLS] [--text TEXT --columns TEXT:MEDIA] [--layout text-left|media-left] [--json]\n  ${BIN} show URL --host ALIAS [--remote-awrit PATH] [--forward PORT] [--session ID]`,
    snapshot:
      `${BIN} snapshot TARGET --out FILE.png [--viewport WIDTHxHEIGHT] [--overwrite] [--wait-ms MS] [--wait-selector CSS] [--json]`,
    setup:
      `${BIN} setup [kitty | agents --claude | plugins] [--yes] [--dry-run] [--uninstall [--purge]] [--browsing useful|always|asked] [--json]`,
    overlay:
      `${BIN} overlay [TARGET | close | status] [--json]\n  ${BIN} overlay --text TEXT   replace the text beside an open video overlay`,
    capture: `${BIN} capture [TARGET] [--comment TEXT] [--region X,Y,W,H] [--wait-ms MS] [--wait-selector CSS] [--json]`,
    video: `${BIN} video PATH [--mode overlay [--text TEXT]] [--json]`,
  };

  const notes: Partial<Record<PresentationCommand, string>> = {
    capabilities: 'Shows what the terminal supports. It does not check that images render.\n',
    context: `NAME: ${HARNESSES.join(', ')}.\n--hook emits a SessionStart hook JSON envelope.\n--visualize loads the bundled visualization guide and drawing-kit paths on demand.\n`,
    show: `MODE: auto, inline, split, tab, overlay, window or companion.\nAndroid devices: ${BIN} device view NAME.\nInline mode needs image support in both the terminal and the agent app, and runs only in a plain shell you own: AWRIT_TERMINAL_OWNER=shell ${BIN} show IMAGE --mode inline.\nInline sizing: --width CELLS, --height CELLS. With --text, use --columns instead of --width.\nLayout with --text: --layout text-left|media-left (default: text-left).\nVideo files (.mp4 .mov .m4v .webm) play in a Kitty overlay; with --mode split they play in a page beside the chat.\n--host runs the page on that ssh host and draws it here; it asks before installing a runtime there.\n--forward PORT reaches a service on this machine from that page; it asks first and only accepts an http(s) URL on localhost. On the remote host, localhost normally means that host.\nCtrl-D leaves the page running there for 10 minutes and prints how to come back with --session ID (a --forward page ends instead); Ctrl-C ends it.\n`,
    capture:
      `Page readiness: --wait-ms MS (0–60000), --wait-selector CSS.\nExample: ${BIN} capture https://example.com --wait-selector main --json\n`,
    snapshot:
      `Page readiness: --wait-ms MS (0–60000), --wait-selector CSS.\nExample: ${BIN} snapshot https://example.com --out page.png --wait-selector main\n`,
    video: 'Prepares frames, or plays the video in a Kitty overlay.\n',
  };

  if (command === 'setup') {
    return `Usage: ${usage.setup}\n\nChoose agents, then proactive vs passive mode (--browsing useful|always|asked controls both browsing and visual explanations). Adds Awrit instructions, bundled drawing kit loaded on demand, and where needed a plugin or feedback extension. Your existing instructions are kept outside the marked Awrit section.\n\nPreview: ${BIN} setup --dry-run\nRemove:  ${BIN} setup --uninstall\nAlso delete saved reviews, captures and logs: ${BIN} setup --uninstall --purge\n`;
  }

  return `Usage: ${usage[command]}\n${notes[command] ? `\n${notes[command]}` : ''}`;
}
