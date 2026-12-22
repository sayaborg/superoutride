import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const sourceRoot = path.join(repositoryRoot, 'src');
const toolRoot = path.join(repositoryRoot, 'tools');
const relativePath = (file) => path.relative(repositoryRoot, file).split(path.sep).join('/');

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(target)));
    else if (entry.isFile() && /\.(?:[cm]?[jt]s|tsx|html)$/.test(entry.name)) files.push(target);
  }
  return files;
}

// Lower domains precede their consumers. Imports within one domain are unrestricted. Every dependency between domains
// goes to a strictly lower rank, so the domains can form no cycle.
const layers = ['core', 'image', 'audio', 'course', 'vehicle', 'content', 'input', 'race', 'view', 'shell'];
const rank = new Map(layers.map((layer, index) => [layer, index]));

function layerOf(relative) {
  const layer = relative.split('/')[1];
  assert.ok(rank.has(layer), `unowned layer: ${relative}`);
  return layer;
}

// The tool directories by where they run, each with the directories it may import; each imports only directories listed
// before it, so they can form no cycle. The core runs in Node and in the browser: the authoring core, then the pictures'
// tools. Node's own I/O and the commands run in Node, the browser's shared parts and its pages in the browser; neither
// side imports the other but the sprite editor, which reads ROMs in the browser through the road data tool's reading
// (its rule below keeps that reading free of Node).
const toolDirectories = new Map([
  ['authoring', []],
  ['graphics', ['authoring']],
  ['node', ['authoring']],
  ['road-data', ['authoring', 'graphics', 'node']],
  ['course', ['authoring', 'node']],
  ['build', ['authoring', 'graphics', 'node']],
  ['race', ['authoring', 'node']],
  ['docs', []],
  ['research', ['authoring', 'node', 'road-data']],
  ['browser-shared', ['authoring']],
  ['workbench', ['authoring', 'browser-shared']],
  ['course-editor', ['authoring', 'browser-shared']],
  ['course-viewer', ['authoring', 'browser-shared']],
  ['sprite-editor', ['authoring', 'graphics', 'browser-shared', 'road-data']],
]);

/** A tool file's directory under `tools/`. */
function toolDirectoryOf(relative) {
  const directory = /^tools\/([^/]+)\//.exec(relative)?.[1];
  assert.ok(directory !== undefined && toolDirectories.has(directory), `unowned tool directory: ${relative}`);
  return directory;
}

// The road data tool's layers, lowest first: the rules every original shares, the CPUs, Sega's 16-bit hardware, the Out
// Run hardware, the Pole Position hardware, the Namco System 2 hardware, Taito's, JALECO's and KONAMI's,
// then each original; its commands (the tool's root's and `outrun-sounds-commands`) lie above them all. The research
// tool (`tools/research/`) lies above the road data tool, which never reads it.
const roadDataLayers = [
  'shared',
  'cpu',
  'sega-16',
  'out-run-hardware',
  'pole-position-hardware',
  'namco-system-2',
  'taito',
  'jaleco',
  'konami',
];

/** A road data module's layer: its rank, and its directory where it is an original's. */
function roadDataLayer(relative) {
  const [, directory, name] = /^tools\/road-data\/(?:([a-z0-9-]+)\/)?([^/]+)$/.exec(relative) ?? [];
  if (name === undefined) return null;
  if (directory === undefined || /-commands\.[jt]s$/.test(name)) return { rank: roadDataLayers.length + 1 };
  const rank = roadDataLayers.indexOf(directory);
  return rank >= 0 ? { rank } : { rank: roadDataLayers.length, original: directory };
}

/** Whether an import or export declaration brings types alone, which leave nothing at run time. */
function typeOnly(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return false;
    if (clause.isTypeOnly) return true;
    const named = clause.namedBindings;
    return (
      !clause.name &&
      named !== undefined &&
      ts.isNamedImports(named) &&
      named.elements.length > 0 &&
      named.elements.every((element) => element.isTypeOnly)
    );
  }
  const clause = node.exportClause;
  return (
    node.isTypeOnly ||
    (clause !== undefined &&
      ts.isNamedExports(clause) &&
      clause.elements.length > 0 &&
      clause.elements.every((element) => element.isTypeOnly))
  );
}

/** A Node module's name with its prefix, whether or not it is imported by it. */
const nodeModule = (ref) => `node:${ref.replace(/^node:/, '')}`;

/** A module's references; `runtime` leaves out those that bring types alone. */
function moduleReferences(file, text, { runtime = false } = {}) {
  if (file.endsWith('.html')) {
    const references = new Set();
    // Extract script containers only; module dependencies inside them are parsed as JavaScript.
    for (const [, attributes, body] of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      const src = attributes.match(/(?:^|\s)src\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (src) references.add(src);
      else for (const ref of moduleReferences(`${file}.mjs`, body, { runtime })) references.add(ref);
    }
    return [...references];
  }
  const syntax = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const references = new Set();
  function visit(node) {
    let ref;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (!(runtime && typeOnly(node))) ref = node.moduleSpecifier;
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      if (!runtime) ref = node.argument.literal;
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      ref = node.moduleReference.expression;
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    )
      ref = node.arguments[0];
    else if (
      (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Worker') ||
      (ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'addModule')
    ) {
      // A worker's or worklet's entry starts a module graph of its own: it is no run-time import of this file.
      const entry = runtime ? undefined : node.arguments?.[0];
      ref =
        entry && ts.isNewExpression(entry) && ts.isIdentifier(entry.expression) && entry.expression.text === 'URL'
          ? entry.arguments?.[0]
          : entry;
    }
    if (ref && ts.isStringLiteralLike(ref)) references.add(ref.text);
    ts.forEachChild(node, visit);
  }
  visit(syntax);
  return [...references];
}

function dependencyTarget(file, ref, options) {
  if (ref.startsWith('.') || ref.startsWith('/') || ref.startsWith('file:'))
    return relativePath(fileURLToPath(new URL(ref, pathToFileURL(file))));
  const resolved = ts.resolveModuleName(ref, file, options, ts.sys).resolvedModule;
  return resolved ? relativePath(resolved.resolvedFileName) : null;
}

function checkDirection(from, to) {
  const edge = `${from} -> ${to}`;
  if (from.startsWith('src/')) {
    assert.ok(!to.startsWith('tools/'), `product depends on authoring: ${edge}`);
    if (to.startsWith('src/')) {
      const source = layerOf(from),
        target = layerOf(to);
      assert.ok(source === target || rank.get(target) < rank.get(source), `upward domain dependency: ${edge}`);
    }
  }
  if (from.startsWith('tools/') && to.startsWith('tools/')) {
    const [source, target] = [toolDirectoryOf(from), toolDirectoryOf(to)];
    assert.ok(
      source === target || toolDirectories.get(source).includes(target),
      `tool directory dependency not declared: ${edge}`,
    );
  }
  // Tools share race and view compositions, never the browser shell; from the shell, every tool may use only
  // its DOM lookup and its reusable DOM controls.
  if (from.startsWith('tools/'))
    assert.ok(
      !to.startsWith('src/shell/') || /^src\/shell\/(?:dom\.[jt]s$|controls\/)/.test(to),
      `tool depends on shell: ${edge}`,
    );
  assert.ok(!to.startsWith('dist/'), `source imports delivery output: ${edge}`);
  const [source, target] = [roadDataLayer(from), roadDataLayer(to)];
  if (source && target) {
    assert.ok(target.rank <= source.rank, `upward road data dependency: ${edge}`);
    assert.ok(
      target.rank < source.rank || source.original === target.original,
      `road data original depends on another: ${edge}`,
    );
    // A command imports no other command's module: the entry alone gathers them.
    assert.ok(
      !/-commands\.[jt]s$/.test(to) ||
        /^tools\/road-data\/road-data-commands\.[jt]s$/.test(to) ||
        /^tools\/road-data\/road-data\.ts$/.test(from),
      `road data command imports another command: ${edge}`,
    );
  }
}

test('module discovery includes type imports, re-exports, dynamic imports and worker entries', () => {
  const text = `
    import type { A } from './a.js';
    export type { B } from './b.js';
    type C = import('./c.js').C;
    const d = import('./d.js');
    const e = require('./e.cjs');
    import f = require('./f.cjs');
    new Worker(new URL('./worker.ts', import.meta.url));
    context.audioWorklet.addModule(new URL('./processor.js', import.meta.url));
    new URL('../../dist/delivery/', import.meta.url);
    // import './not-a-dependency.js';
  `;
  assert.deepEqual(moduleReferences('fixture.ts', text), [
    './a.js',
    './b.js',
    './c.js',
    './d.js',
    './e.cjs',
    './f.cjs',
    './worker.ts',
    './processor.js',
  ]);
  // A Node module is one with its prefix or without it.
  assert.deepEqual(['fs', 'node:fs', 'fs/promises'].map(nodeModule), ['node:fs', 'node:fs', 'node:fs/promises']);
});

test('run-time references leave out what brings types alone and worker entries', () => {
  const text = `
    import type { A } from './a.js';
    import { type B, type C } from './b.js';
    import { type D, e } from './d.js';
    export type { F } from './f.js';
    export { g } from './g.js';
    type H = import('./h.js').H;
    const i = import('./i.js');
    new Worker(new URL('./worker.ts', import.meta.url));
  `;
  assert.deepEqual(moduleReferences('fixture.ts', text, { runtime: true }), ['./d.js', './g.js', './i.js']);
});

test('HTML tool scripts include inline imports, module sources and worklet entries', () => {
  const text = `<script type="module" src="./external.mjs"></script>
    <script type="module">import './inline.js';
      context.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));</script>`;
  assert.deepEqual(moduleReferences('fixture.html', text), ['./external.mjs', './inline.js', './worklet.js']);
});

test('the tool directories import only directories listed before them, each side never the other', () => {
  const listed = [...toolDirectories.keys()];
  for (const [directory, imports] of toolDirectories)
    for (const target of imports)
      assert.ok(listed.indexOf(target) < listed.indexOf(directory), `${directory} imports ${target} listed after it`);
  assert.throws(() => checkDirection('tools/authoring/a.ts', 'tools/course/b.ts'), /not declared/);
  assert.throws(() => checkDirection('tools/authoring/a.ts', 'tools/browser-shared/b.ts'), /not declared/);
  assert.throws(() => checkDirection('tools/build/a.ts', 'tools/browser-shared/b.ts'), /not declared/);
  assert.throws(() => checkDirection('tools/workbench/a.ts', 'tools/node/b.ts'), /not declared/);
  assert.throws(() => checkDirection('tools/course/a.ts', 'tools/build/b.ts'), /not declared/);
  assert.throws(() => checkDirection('tools/elsewhere/a.ts', 'tools/authoring/b.ts'), /unowned tool directory/);
  assert.doesNotThrow(() => checkDirection('tools/course/a.ts', 'tools/node/b.ts'));
  assert.doesNotThrow(() => checkDirection('tools/sprite-editor/a.ts', 'tools/road-data/shared/zip.ts'));
});

test('root and layer direction rejects inverse dependencies without broad exemptions', () => {
  assert.throws(() => checkDirection('src/core/a.ts', 'tools/build/b.ts'), /product depends on authoring/);
  assert.throws(() => checkDirection('src/core/a.ts', 'src/image/b.ts'), /upward domain dependency/);
  assert.throws(() => checkDirection('tools/build/a.ts', 'dist/core/b.js'), /source imports delivery output/);
  assert.throws(() => checkDirection('src/image/a.ts', 'dist/core/b.js'), /source imports delivery output/);
  assert.throws(() => checkDirection('tools/graphics/a.ts', 'dist/core/b.js'), /source imports delivery output/);
  assert.doesNotThrow(() => checkDirection('tools/build/a.ts', 'src/core/b.ts'));
  assert.throws(() => checkDirection('tools/course/a.ts', 'src/shell/b.ts'), /tool depends on shell/);
  assert.doesNotThrow(() => checkDirection('tools/graphics/a.ts', 'src/shell/dom.ts'));
  assert.doesNotThrow(() => checkDirection('src/image/a.ts', 'src/core/b.ts'));
  const road = (module) => `tools/road-data/${module}.ts`;
  assert.throws(() => checkDirection(road('shared/a'), road('sega-16/b')), /upward road data dependency/);
  assert.throws(() => checkDirection(road('out-run-hardware/a'), road('outrun/b')), /upward road data dependency/);
  assert.throws(() => checkDirection(road('outrun/a'), road('road-data-commands')), /upward road data dependency/);
  assert.throws(() => checkDirection(road('turbo-outrun/a'), road('outrun/b')), /original depends on another/);
  assert.doesNotThrow(() => checkDirection(road('outrun/outrun-commands'), road('road-data-commands')));
  assert.doesNotThrow(() => checkDirection(road('turbo-outrun/turbo-outrun-commands'), road('outrun/b')));
  assert.doesNotThrow(() => checkDirection(road('outrun/a'), road('outrun/b')));
  assert.throws(
    () => checkDirection(road('at-speed-commands'), 'tools/road-data/outrun/outrun-commands.js'),
    /command imports another command/,
  );
  assert.doesNotThrow(() =>
    checkDirection('tools/road-data/road-data.ts', 'tools/road-data/outrun/outrun-commands.js'),
  );
  // A command's name ending in a digit (`final-lap-2-commands`) is a command's all the same.
  for (const original of ['final-lap-2', 'wec-le-mans-24']) {
    const commands = `tools/road-data/${original}/${original}-commands.js`;
    assert.throws(() => checkDirection(road('at-speed-commands'), commands), /command imports another command/);
    assert.doesNotThrow(() => checkDirection('tools/road-data/road-data.ts', commands));
  }
  assert.doesNotThrow(() => checkDirection(road('outrun/outrun-commands'), road('road-data-commands')));
  assert.throws(
    () => checkDirection(road('outrun/a'), 'tools/road-data/outrun/outrun-commands.js'),
    /upward road data dependency/,
  );
  assert.doesNotThrow(() => checkDirection(road('enduro-racer/a'), road('sega-16/b')));
});

test('the research is run by its own command alone: no test imports it, no other script names it', async () => {
  for (const file of await collectFiles(path.join(repositoryRoot, 'tests')))
    for (const ref of moduleReferences(file, await readFile(file, 'utf8')))
      assert.ok(
        !dependencyTarget(file, ref, {})?.startsWith('tools/research/'),
        `a test reads the research: ${relativePath(file)} -> ${ref}`,
      );
  const { scripts } = JSON.parse(await readFile(path.join(repositoryRoot, 'package.json'), 'utf8'));
  assert.deepEqual(
    Object.keys(scripts).filter((name) => /tools\/research|run research/.test(scripts[name])),
    ['research'],
  );
});

test('engine and authoring dependencies follow their declared directions, including type imports', async () => {
  const entries = await readdir(sourceRoot, { withFileTypes: true });
  assert.deepEqual(
    entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort(),
    [...layers].sort(),
    'src contains exactly the ten domain directories',
  );
  assert.ok(
    entries.every((entry) => entry.isDirectory()),
    'src has no root-level files',
  );

  // Each source file's dependencies, for the authoring core's platform rule below, and those it needs at run time.
  const graph = new Map();
  const runtimeGraph = new Map();
  for (const root of [sourceRoot, toolRoot]) {
    const configPath = path.join(repositoryRoot, root === sourceRoot ? 'tsconfig.json' : 'tsconfig.tools.json');
    const config = ts.getParsedCommandLineOfConfigFile(
      configPath,
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) =>
          assert.fail(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
      },
    );
    assert.ok(config, 'dependency resolution has a valid TypeScript configuration');
    for (const file of await collectFiles(root)) {
      const from = relativePath(file);
      const text = await readFile(file, 'utf8');
      runtimeGraph.set(
        from,
        moduleReferences(file, text, { runtime: true })
          .map((ref) => dependencyTarget(file, ref, config.options))
          .filter((to) => to !== null)
          .map((to) => to.replace(/\.js$/, '.ts')),
      );
      const targets = [];
      for (const ref of moduleReferences(file, text)) {
        if (isBuiltin(ref)) targets.push(nodeModule(ref));
        const to = dependencyTarget(file, ref, config.options);
        if (!to) continue;
        checkDirection(from, to);
        targets.push(to);
      }
      graph.set(from, targets);
    }
  }
  // What runs in the browser reaches no Node module: the game, the tools' shared parts, the course viewer, and the
  // authoring core, which runs in Node too and so reaches no shell either.
  const reach = (roots, refused) => {
    const reached = [...graph.keys()].filter((file) => roots.some((root) => file.startsWith(root)));
    for (const root of roots)
      assert.ok(
        reached.some((file) => file.startsWith(root)),
        `${root} holds no source`,
      );
    for (const file of reached)
      for (const target of graph.get(file) ?? []) {
        // Relative imports name the emitted `.js` file of a TypeScript source.
        const to = graph.has(target) ? target : target.replace(/\.js$/, '.ts');
        assert.ok(!to.startsWith(refused), `${roots.join(', ')} reaches ${refused}: ${file} -> ${to}`);
        if (!reached.includes(to)) reached.push(to);
      }
  };
  reach(['src/', 'tools/authoring/', 'tools/browser-shared/', 'tools/course-viewer/'], 'node:');
  reach(['tools/authoring/'], 'src/shell/');
  // The road data tool's ROM reading runs in the browser too (the sprite editor's ROM extract): the zips, the ROM set,
  // each original's `-rom` module and the sprite reading the sprite editor imports reach no Node module.
  const reading = [...graph.keys()].filter((file) =>
    /^tools\/road-data\/(?:shared\/zip|shared\/rom-set|[a-z-]+\/[a-z-]+-rom|enduro-racer\/enduro-racer-sprites)\.ts$/.test(
      file,
    ),
  );
  for (const file of reading)
    for (const target of graph.get(file) ?? []) {
      const to = graph.has(target) ? target : target.replace(/\.js$/, '.ts');
      assert.ok(!to.startsWith('node:'), `ROM reading reaches a Node module: ${file} -> ${to}`);
      if (!reading.includes(to)) reading.push(to);
    }
  // No file needs at run time, however indirectly, a file that needs it; files may share types both ways.
  const state = new Map();
  const visit = (file, trail) => {
    if (state.get(file) === 'done') return;
    assert.notEqual(state.get(file), 'open', `run-time cycle: ${[...trail, file].join(' -> ')}`);
    state.set(file, 'open');
    for (const target of runtimeGraph.get(file) ?? []) if (runtimeGraph.has(target)) visit(target, [...trail, file]);
    state.set(file, 'done');
  };
  for (const file of runtimeGraph.keys()) visit(file, []);
});
