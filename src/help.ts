import { BIN } from './bin';
import { ANDROID_COMMANDS, DEVICE_COMMAND_OPTIONS } from './adb/androidCli';
import { type Option, options, type ParsedOptions, possibleOptions } from './args';

const DEVICE_GROUPS: [string, string, string][] = [
  ['Devices', 'list', 'List managed and connected devices'],
  ['Devices', 'show NAME', 'Show one device in detail'],
  ['Devices', 'create NAME', 'Create a managed device'],
  ['Devices', 'start NAME', 'Start a device'],
  ['Devices', 'stop NAME', 'Stop a device'],
  ['Devices', 'delete NAME', 'Delete a device'],
  ['Devices', 'prune', 'Remove orphan containers and stale locks'],
  ['Look', 'view NAME|SERIAL', 'Open the live device screen'],
  ['Look', 'screenshot NAME --out FILE', 'Save a device screenshot'],
  ['Apps', 'install NAME APK', 'Install an APK'],
  ['Apps', 'reverse NAME PORT[:PORT]', 'Forward a device port'],
  ['Apps', 'logcat NAME', 'Show device logs'],
  ['Setup', 'doctor', 'Check KVM, Podman and memory'],
  ['Setup', 'build', 'Build an SDK-only emulator image'],
];


export function showHelp(opts: ParsedOptions = options): void {
  const command = ANDROID_COMMANDS.find((value) => value === opts.deviceCommand);
  const device = opts.deviceCommand !== undefined;
  const groups: [string, Option[]][] = [];
  let usage = `${BIN} [options] [url]\n       ${BIN} device VERB [NAME] [options]`;
  let footer = [
    'Examples:',
    `  ${BIN} https://example.com`,
    `  ${BIN} device create phone    Then: ${BIN} device start phone, ${BIN} device view phone`,
    '',
    'Commands: device, status, setup, show, capture, overlay, snapshot, video, capabilities, context, tool',
    `More: ${BIN} COMMAND --help, ${BIN} --dev --help`,
    '',
  ].join('\n');

  if (device) {
    usage = `${BIN} device ${command ?? 'VERB'} [NAME] [options]`;
    const overviewOptions: Option[] = [
      'api',
      'image',
      'device',
      'resolution',
      'ram',
      'cold',
      'port',
      'force',
      'out',
    ];
    groups.push([
      'Options',
      ['help', 'json', ...(command ? DEVICE_COMMAND_OPTIONS[command] : overviewOptions)],
    ]);
    if (command) {
      footer = `More: ${BIN} device --help\n`;
    } else {
      const lines = ['Commands:'];
      let title = '';
      for (const [group, verb, description] of DEVICE_GROUPS) {
        if (group !== title) {
          title = group;
          lines.push(`  ${group}:`);
        }
        lines.push(`    ${verb}  ${description}`);
      }
      footer = `${lines.join('\n')}\n\nUse ${BIN} device VERB --help for command options.\n`;
    }
    if (command && ['create', 'start', 'stop', 'delete'].includes(command)) {
      usage = `${BIN} device ${command} NAME [options]`;
    }
    if (command === 'view') usage = `${BIN} device view NAME|SERIAL [options]`;
    if (command === 'install') usage = `${BIN} device install NAME APK [options]`;
    if (command === 'reverse') usage = `${BIN} device reverse NAME PORT[:PORT] [options]`;
    if (command === 'build' || command === 'doctor' || command === 'list') {
      usage = `${BIN} device ${command} [options]`;
    }
    if (command === 'build')
      footer =
        `Builds an SDK-only base image. It cannot run Android. The minimal AOSP 13 image builds itself on first start: ${BIN} device create NAME --image=localhost/awrit-android-aosp:latest\n`;
    if (command === 'create')
      footer =
        'Default: minimal AOSP 13 (same as --image=aosp; built locally on first start, about 2 GB, no Play Services).\nGoogle APIs Android (12 GB, with Play Services): --api=13.\n';
  } else if (opts.dev) {
    groups.push([
      'Development',
      [
        'help',
        'dev',
        'rebuild',
        'no-paint',
        'debug-paint',
        'transparent',
        'design',
        'debug-port',
      ],
    ]);
    footer = `More: ${BIN} --help, ${BIN} device --help\n`;
  } else {
    groups.push(['Options', ['help', 'pick', 'version', 'url']]);
  }

  process.stdout.write(`\x1b[0mUsage: ${usage}\n\n`);
  for (const [title, keys] of groups) {
    process.stdout.write(`${title}:\n`);
    const rows = keys.map((key) => {
      const option = possibleOptions[key];
      const argument = 'arg' in option ? `=${option.arg === true ? 'URL' : option.arg}` : '';
      const flag = option.short
        ? `-${option.short}, --${key}${argument}`
        : `--${key}${argument}`;
      return [flag, option.description] as const;
    });
    const width = Math.max(...rows.map(([flag]) => flag.length));
    for (const [flag, description] of rows) {
      process.stdout.write(`  ${flag.padEnd(width)}  ${description}\n`);
    }
    process.stdout.write('\n');
  }
  process.stdout.write(footer);
}
