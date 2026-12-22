import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * The browser-tools build: the course viewer, a self-contained, versioned output tree under dist/tools. It delivers no
 * content; the content build owns dist/delivery, which the viewer reads as the game does.
 */
const root = new URL('../../', import.meta.url);
await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['tools/course-viewer/course-viewer.ts', 'tools/course-viewer/map-worker.ts'],
  outbase: 'tools',
  outdir: 'dist/tools',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  tsconfig: 'tsconfig.tools.json',
  chunkNames: 'shared/[name]-[hash]',
});
for (const name of ['course-viewer.html', 'course-viewer.css'])
  await copyFile(new URL(`tools/course-viewer/${name}`, root), new URL(`dist/tools/course-viewer/${name}`, root));
