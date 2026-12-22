import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Run the startup policy without launching or changing the installed owner.
const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
const gpuStartup = readFileSync(new URL('./gpuStartup.ts', import.meta.url), 'utf8');
const startup = gpuStartup.slice(gpuStartup.indexOf('// Configure Chromium'));

test('configures graphics before loading owner dependencies', () => {
  expect(main.startsWith("import './gpuStartup';\n")).toBe(true);
});

function startupSwitches(backend: string, env: NodeJS.ProcessEnv, initial = 'SmoothScrolling', platform = 'linux', explicit = true) {
  const switches = new Map([['ozone-platform', backend], ['enable-features', initial]]);
  vm.runInNewContext(startup, {
    process: { platform, env, argv: explicit && backend ? [`--ozone-platform=${backend}`] : [] },
    app: { commandLine: { getSwitchValue: (key: string) => switches.get(key) ?? '', appendSwitch: switches.set.bind(switches) } },
  });
  return Object.fromEntries(switches);
}

const wayland = { WAYLAND_DISPLAY: 'wayland-test' };

function features(backend: string, env: NodeJS.ProcessEnv, initial = 'SmoothScrolling', platform = 'linux') {
  return startupSwitches(backend, env, initial, platform)['enable-features'];
}

test('does not force Vulkan on Wayland where it breaks offscreen video', () => {
  expect(features('wayland', {})).toBe('SmoothScrolling');
  expect(features('', wayland)).toBe('SmoothScrolling');
  expect(features('auto', wayland)).toBe('SmoothScrolling');
  expect(features('wayland', {}, 'SmoothScrolling,Vulkan')).toBe('SmoothScrolling,Vulkan');
});

test('never changes Ozone after Electron has initialized native surfaces', () => {
  for (const backend of ['', 'auto', 'wayland', 'x11', 'headless']) {
    expect(startupSwitches(backend, { ...wayland, DISPLAY: ':test' })['ozone-platform']).toBe(backend);
  }
  // Electron may synthesize a Wayland switch from the desktop environment.
  expect(startupSwitches('wayland', { ...wayland, DISPLAY: ':test' }, 'SmoothScrolling', 'linux', false)['ozone-platform']).toBe('wayland');
  expect(startupSwitches('wayland', { ...wayland, DISPLAY: ':test' })['ozone-platform']).toBe('wayland');
  expect(startupSwitches('headless', { ...wayland, DISPLAY: ':test' })['ozone-platform']).toBe('headless');
  expect(startupSwitches('', { DISPLAY: ':test' }, 'Vulkan:option/value')['enable-features']).toBe('Vulkan:option/value');
  expect(startupSwitches('', { DISPLAY: ':test' }, 'SmoothScrolling', 'darwin')['ozone-platform']).toBe('');
});

test('preserves Vulkan defaults on X11 and headless Linux, and leaves macOS unchanged', () => {
  expect(features('x11', wayland)).toBe('SmoothScrolling,Vulkan');
  expect(features('headless', wayland)).toBe('SmoothScrolling,Vulkan');
  expect(features('', {})).toBe('SmoothScrolling,Vulkan');
  expect(features('', {}, 'SmoothScrolling', 'darwin')).toBe('SmoothScrolling');
});
