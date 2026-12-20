import { buildBrowserBindings } from './browserBindings';
import type { ModifierName } from './designKey';
import { loadKeyBindings } from './keybindings';
import { loadSessionConfig } from './session';
import { createNewWindow, cycleFocus } from './windows';

let activeConfig: typeof import('../config.js') | undefined;

export function getBaseBrowserBindings(config = activeConfig, modifier?: ModifierName) {
  if (!config?.keybindings) return undefined;
  return buildBrowserBindings(config, {
    bindingRemaps: {},
    ...(modifier ? { modifier } : {}),
    createNewWindow,
    cycleFocus,
  });
}

export function reloadKeyBindings(config = activeConfig) {
  if (!config?.keybindings) return;
  loadKeyBindings({
    keybindings: buildBrowserBindings(config, {
      createNewWindow,
      cycleFocus,
    }),
  });
}

export function loadBrowserConfig(config: typeof import('../config.js')) {
  activeConfig = config;
  if (config.keybindings) {
    reloadKeyBindings(config);
  }
  if (config.profile !== undefined) {
    loadSessionConfig({ profile: config.profile });
  }
}
