import type { JSX } from 'solid-js';

// Lucide-style outline icons (ISC licence): 24px grid, rounded 1.75px strokes.
const paths = {
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4m0 4h.01',
  'arrow-up-right': 'M7 17 17 7M7 7h10v10',
  back: 'm12 19-7-7 7-7M19 12H5',
  check: 'm5 12 4 4L19 6',
  'chevron-left': 'm15 18-6-6 6-6',
  'chevron-right': 'm9 18 6-6-6-6',
  'chevron-up': 'm18 15-6-6-6 6',
  'chevron-down': 'm6 9 6 6 6-6',
  clear: 'M18 6 6 18M6 6l12 12',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  fit: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  lock: 'M8 11V7a4 4 0 0 1 8 0v4M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  minus: 'M5 12h14',
  play: 'M6 3l14 9-14 9V3z',
  plus: 'M5 12h14M12 5v14',
  'rotate-cw': 'M20 7v5h-5M19 12a7 7 0 1 0-2 5',
  search: 'm21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  'send-horizontal': 'M3.7 3.1a.5.5 0 0 0-.7.6l2.8 7.6a1 1 0 0 1 0 .7L3 19.6a.5.5 0 0 0 .7.6l17.9-7.8a.5.5 0 0 0 0-.9Z M6 12h16',
  tab: 'M3 9h18M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2',
  terminal: 'm4 17 6-6-6-6m8 14h8',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6',
} as const;

export function Icon(props: { name: keyof typeof paths; class?: string }): JSX.Element {
  return (
    <svg
      class={props.class ?? 'w-4 h-4'}
      fill="none"
      stroke="currentColor"
      stroke-width={props.name === 'grip' ? '3' : '1.75'}
      stroke-linecap="round"
      stroke-linejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={paths[props.name]} />
    </svg>
  );
}
