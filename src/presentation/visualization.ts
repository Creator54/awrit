import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Keep large drawing instructions out of session-start context. */
export function visualizationGuidance(skillPath: string | undefined): string {
  if (!skillPath) throw new Error('Visualization bundle unavailable: run the packaged awrit launcher');
  const root = path.resolve(path.dirname(skillPath), 'visualization');
  for (const file of ['GUIDE.md', 'anatomy/kit/iso-kit.mjs', 'anatomy/scripts/inline-kit.mjs', 'anatomy/examples/dial-indicator/build.mjs', 'anatomy/LICENSE']) {
    let ok = false;
    try {
      ok = statSync(path.join(root, file)).isFile();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (!ok) throw new Error(`Missing visualization asset: ${file}`);
  }
  const quotedRuntime = `'${process.execPath.replaceAll("'", `'\\''`)}'`;
  return readFileSync(path.join(root, 'GUIDE.md'), 'utf8')
    .replaceAll('{{ROOT}}', () => root)
    .replaceAll('{{RUNTIME}}', () => quotedRuntime);
}
