import { app } from 'electron';

// Configure Chromium before importing the owner window/session dependency graph.
// Vulkan enables Linux WebGPU, but native Wayland blanks offscreen video.
// The terminal launcher selects XWayland before Electron starts; never change Ozone here.
if (process.platform === 'linux') {
  const backend = app.commandLine.getSwitchValue('ozone-platform');
  const wayland = backend === 'wayland' ||
    ((!backend || backend === 'auto') && Boolean(process.env.WAYLAND_DISPLAY || process.env.WAYLAND_SOCKET));
  const features = app.commandLine.getSwitchValue('enable-features');
  if (!wayland && !features.split(',').some((feature) => feature.split(/[<:]/, 1)[0] === 'Vulkan'))
    app.commandLine.appendSwitch('enable-features', [features, 'Vulkan'].filter(Boolean).join(','));
}
