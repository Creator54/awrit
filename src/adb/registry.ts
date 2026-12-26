import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getAppDataPath } from '../paths';

export interface DeviceProfile {
  name: string;
  type: 'podman' | 'emulator' | 'physical';
  containerId?: string;
  serial?: string;
  port?: number;
  status: 'running' | 'stopped' | 'offline';
  image?: string;
  deviceModel?: string;
  resolution?: DeviceResolution;
  ramMb?: number;
  cold?: boolean;
  createdAt: number;
}

export type DeviceResolution = { width: number; height: number; density?: number };

export interface AndroidRegistry {
  version: 1;
  devices: Record<string, DeviceProfile>;
}

export function getRegistryPath(): string {
  if (process.env.LUMEK_ANDROID_REGISTRY_PATH) {
    return process.env.LUMEK_ANDROID_REGISTRY_PATH;
  }
  return path.join(getAppDataPath(), 'android-devices.json');
}

export function loadRegistry(): AndroidRegistry {
  const regPath = getRegistryPath();
  try {
    if (existsSync(regPath)) {
      const data = JSON.parse(readFileSync(regPath, 'utf8'));
      if (data && data.version === 1 && typeof data.devices === 'object') {
        return data as AndroidRegistry;
      }
    }
  } catch (_e) {}
  return { version: 1, devices: {} };
}

export function getAdbSerialForDevice(target: string): string {
  const registry = loadRegistry();
  const dev = registry.devices[target];
  if (dev?.serial) {
    return dev.serial;
  }
  return target;
}
