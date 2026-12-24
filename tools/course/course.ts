import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
interface RenderFrame {
  output: string;
  section: string;
  s: number;
  l: number;
  vehicle: string;
  stats: RenderMeasurements;
}
import path from 'node:path';
import { PNG } from 'pngjs';
import type { RenderMeasurements } from '../../src/view/renderer.js';
import { createCourseFrameRenderer, regularStations } from '../authoring/course-views.js';
import { expandRgb555Pixels } from '../../src/image/rgb555.js';
import { writeCourseReport } from './course-report.js';
import {
  options,
  loadCourse,
  numberOption,
  numberText,
  valueOptions,
  atomicWrite,
  directoryNames,
  reportError,
  outsideContent,
  openCourseContent,
} from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { readCourseStructure } from '../authoring/course-structure.js';
import {
  addCoursePlanElement,
  moveCourseElement,
  removeCoursePlanElement,
  setCourseNumbers,
  type CourseEditResult,
} from '../authoring/course-edits.js';
import { isPointer, type Json } from '../authoring/json-pointer.js';
import {
  bindCourseLateral,
  combineCourseElements,
  explodeCourseRepeat,
  unbindCourseLateral,
  type CourseFormResult,
} from '../authoring/course-forms.js';
import { normalizeCoursePositions } from '../authoring/course-joints.js';
import {
  addCourseLane,
  moveCourseLane,
  removeCourseLane,
  removeCourseWidthKnot,
  setCourseCenterLane,
  taperCourseWidth,
} from '../authoring/course-lane-edits.js';

const EDITS = [
  'set',
  'move',
  'add-plan',
  'remove-plan',
  'normalize',
  'add-lane',
  'remove-lane',
  'move-lane',
  'center-lane',
  'taper',
  'remove-width',
];
const FORMS = ['explode', 'combine', 'bind', 'unbind'];
const [verb, file, ...args] = process.argv.slice(2);
try {
  requireInput(
    ['compile', 'render', 'report', 'structure', ...EDITS, ...FORMS].includes(verb!) && file,
    '/arguments',
    `Usage: npm run course -- compile|render|report|structure|${[...EDITS, ...FORMS].join('|')} course.json [options]`,
  );
  if (EDITS.includes(verb!)) await editVerb(file);
  else if (FORMS.includes(verb!)) await formVerb(file);
  else if (verb === 'structure') {
    // The form of the document as saved, compiled or not: read alone, without the content.
    const opts = options(args, valueOptions(['--section']));
    using content = await openCourseContent();
    const structure = readCourseStructure(await content.document(file));
    const sections = opts.has('--section')
      ? structure.sections.filter((section) => section.id === opts.get('--section'))
      : structure.sections;
    requireInput(sections.length, '/section', 'Unknown Section');
    console.log(JSON.stringify({ ok: true, ...structure, sections }));
  } else await compiledCourseVerb(file);
} catch (error) {
  reportError(error);
}

/**
 * The Pointer `text` an option of this command gives, or refused: one misspelt (its first `/` left out) would name
 * another place, or none.
 */
function pointerText(text: string, flag: string): string {
  requireInput(isPointer(text), `/arguments/${flag}`, `Expected a JSON Pointer such as /sections/0, not ${text}`);
  return text;
}

/**
 * The edits that keep the document's form, read from the document as saved: the changed values are printed, and with
 * `--out` the edited document is written in the saved layout.
 */
async function editVerb(file: string) {
  const flags = {
    set: ['--values'],
    move: ['--element', '--ds', '--dl', '--fields', '--step'],
    'add-plan': ['--section', '--index', '--kind', '--length', '--radius', '--turn'],
    'remove-plan': ['--element'],
    normalize: [],
    'add-lane': ['--section', '--index', '--kind', '--width'],
    'remove-lane': ['--element'],
    'move-lane': ['--element', '--step'],
    'center-lane': ['--section', '--lane'],
    taper: ['--element', '--start', '--end', '--width'],
    'remove-width': ['--element'],
  }[verb!]!;
  const opts = options(args, valueOptions([...flags, '--out']));
  using content = await openCourseContent(opts.get('--out'));
  const document = (await content.document(file)) as Json;
  const number = (flag: string) => numberOption(opts, flag);
  const pointer = (flag: string) => pointerText(opts.get(flag) ?? '', flag);
  let result: CourseEditResult;
  if (verb === 'set') {
    requireInput(opts.has('--values'), '/values', 'Name the values: /pointer=number,...');
    result = setCourseNumbers(
      document,
      opts
        .get('--values')!
        .split(',')
        .map((pair) => {
          const at = pair.lastIndexOf('=');
          requireInput(at > 0, '/values', `Expected /pointer=number: ${pair}`);
          return {
            pointer: pointerText(pair.slice(0, at), '--values'),
            value: numberText(pair.slice(at + 1), '/arguments/--values'),
          };
        }),
    );
  } else if (verb === 'move') {
    const named = pointer('--element');
    const elements = readCourseStructure(document).sections.flatMap((section) => section.elements);
    const element =
      elements.find((e) => e.pointer === named && e.point === 'authored') ?? elements.find((e) => e.pointer === named);
    requireInput(element, '/element', 'Name an element by its Pointer');
    result = moveCourseElement(document, element, {
      ds: opts.has('--ds') ? number('--ds') : 0,
      dl: opts.has('--dl') ? number('--dl') : 0,
      ...(opts.has('--fields') ? { fields: opts.get('--fields')!.split(',') } : {}),
      step: opts.has('--step') ? number('--step') : null,
    });
  } else if (verb === 'add-plan') {
    const kind = opts.get('--kind');
    requireInput(kind === 'straight' || kind === 'arc', '/kind', 'The kind is straight or arc');
    const turn = opts.get('--turn');
    requireInput(kind === 'straight' || turn === 'left' || turn === 'right', '/turn', 'An arc turns left or right');
    result = addCoursePlanElement(
      document,
      pointer('--section'),
      number('--index'),
      kind === 'straight'
        ? { kind, length: number('--length') }
        : { kind, length: number('--length'), radius: number('--radius'), turn: turn as 'left' | 'right' },
    );
  } else if (verb === 'remove-plan') result = removeCoursePlanElement(document, pointer('--element'));
  else if (verb === 'add-lane') {
    const kind = opts.get('--kind') ?? 'lane';
    requireInput(kind === 'lane' || kind === 'median', '/kind', 'The kind is lane or median');
    result = addCourseLane(document, pointer('--section'), number('--index'), kind, number('--width'));
  } else if (verb === 'remove-lane') result = removeCourseLane(document, pointer('--element'));
  else if (verb === 'move-lane') {
    const step = number('--step');
    requireInput(step === -1 || step === 1, '/step', 'The step is -1 or 1');
    result = moveCourseLane(document, pointer('--element'), step);
  } else if (verb === 'center-lane')
    result = setCourseCenterLane(document, pointer('--section'), opts.get('--lane') ?? '');
  else if (verb === 'taper')
    result = taperCourseWidth(document, pointer('--element'), number('--start'), number('--end'), number('--width'));
  else if (verb === 'remove-width') result = removeCourseWidthKnot(document, pointer('--element'));
  else result = { ok: true, ...normalizeCoursePositions(document) };
  requireInput(result.ok, '/edit', result.ok ? '' : result.reason);
  await content.write(result.document);
  console.log(JSON.stringify({ ok: true, changes: result.changes }));
}

/**
 * The operations that change how the document is written: the changed values and the shift (the largest move of
 * anything the Section resolves, metres) are printed, and with `--out` the edited document is written.
 */
async function formVerb(file: string) {
  const flags = {
    explode: ['--repeat'],
    combine: ['--elements', '--tolerance'],
    bind: ['--lateral', '--boundary', '--lane', '--side'],
    unbind: ['--lateral'],
  }[verb!]!;
  const opts = options(args, valueOptions([...flags, '--out']));
  using content = await openCourseContent(opts.get('--out'));
  const document = (await content.document(file)) as Json;
  const pointer = (flag: string) => pointerText(opts.get(flag) ?? '', flag);
  const lateral = pointer('--lateral');
  const [element, field] = [lateral.slice(0, lateral.lastIndexOf('/')), lateral.slice(lateral.lastIndexOf('/') + 1)];
  const result: CourseFormResult =
    verb === 'explode'
      ? explodeCourseRepeat(document, pointer('--repeat'))
      : verb === 'combine'
        ? combineCourseElements(
            document,
            (opts.get('--elements') ?? '').split(',').map((text) => pointerText(text, '--elements')),
            numberOption(opts, '--tolerance', { min: 0 }, 0),
          )
        : verb === 'bind'
          ? bindCourseLateral(
              document,
              element,
              field,
              opts.has('--lane')
                ? { lane: opts.get('--lane')!, side: (opts.get('--side') ?? 'center') as 'left' | 'center' | 'right' }
                : { boundary: opts.get('--boundary') ?? '' },
            )
          : unbindCourseLateral(document, element, field);
  requireInput(result.ok, result.ok ? '/operation' : (result.pointer ?? '/operation'), result.ok ? '' : result.reason);
  await content.write(result.document);
  console.log(JSON.stringify({ ok: true, shift: result.shift, changes: result.changes }));
}

/** The verbs over the compiled course: compile, render and report. */
async function compiledCourseVerb(file: string) {
  const flags =
    verb === 'compile'
      ? ['--images']
      : verb === 'report'
        ? ['--images', '--section', '--out', '--step']
        : ['--images', '--section', '--s', '--l', '--vehicle', '--out', '--start', '--end', '--step'];
  const opts = options(args, valueOptions(flags));
  using opened = await openCourseContent();
  const { course, content } = await loadCourse(opened.store, file, opts.get('--images'));
  const result: {
    ok: boolean;
    course: string;
    identity: CompiledCourse['identity'];
    sections: { id: string; length: number; sprites: number }[];
    type?: CompiledCourse['type'];
    entrySection?: string;
    ground?: Record<string, number>;
    render?: RenderFrame | { frames: RenderFrame[] };
    report?: Awaited<ReturnType<typeof writeCourseReport>>;
  } = {
    ok: true,
    course: course.id,
    identity: course.identity,
    sections: course.sections.map((s) => ({
      id: s.id,
      length: s.coordinates.domain.end,
      sprites: s.appearance.sprites.length,
    })),
  };
  const section = opts.has('--section')
    ? course.sections.find((s) => s.id === opts.get('--section'))
    : course.sections[0];
  requireInput(section, '/section', 'Unknown Section');
  if (verb === 'compile') {
    result.type = course.type;
    result.entrySection = course.sections[0].id;
    // The report sums each Section's color ground metrics; the maximum is the course maximum.
    const metrics = course.sections.map((s) => s.appearance.color.metrics);
    result.ground = {
      sectionCount: metrics.length,
      expandedStrips: metrics.reduce((n, m) => n + m.expandedStrips, 0),
      maxActiveStrips: Math.max(...metrics.map((m) => m.maxActiveStrips)),
    };
  } else if (verb === 'render') {
    const sequence = ['--start', '--end', '--step'].some((f) => opts.has(f));
    let stations;
    if (sequence) {
      requireInput(
        !opts.has('--s') && ['--start', '--end', '--step'].every((f) => opts.has(f)),
        '/sequence',
        'Specify start/end/step together, separately from s',
      );
      const start = numberOption(opts, '--start', { min: 0, max: section.coordinates.domain.end }),
        end = numberOption(opts, '--end', { min: start, max: section.coordinates.domain.end }),
        step = numberOption(opts, '--step', { min: 0.01 });
      stations = regularStations(start, end, step, 240);
    } else {
      const max = section.coordinates.domain.end;
      stations = [numberOption(opts, '--s', { min: 0, max }, Math.min(45, max))];
    }
    const l = numberOption(opts, '--l', { min: -1000, max: 1000 }, 0);
    requireInput(
      !opts.has('--vehicle') ||
        content.definitions.vehicles.some((e) => e.compiledVehicle.id === opts.get('--vehicle')),
      '/vehicle',
      'Unknown vehicle',
    );
    const renderer = createCourseFrameRenderer(content, course, section, {
      ...(opts.has('--vehicle') ? { vehicle: opts.get('--vehicle')! } : {}),
    });
    const destination = await outsideContent(opts.get('--out') ?? (sequence ? 'frames' : 'frame.png'));
    // Two sequences in one directory would read as one.
    requireInput(
      !sequence || !(await directoryNames(destination)).some((name) => /^\d{4}\.png$/.test(name)),
      '/arguments/--out',
      `${destination} holds the frames of another sequence`,
    );
    const frames: RenderFrame[] = [];
    for (const [i, s] of stations.entries()) {
      const frame = renderer.render(s, l);
      const rgba = new Uint32Array(frame.pixels.length),
        png = new PNG({ width: frame.width, height: frame.height });
      expandRgb555Pixels(frame.pixels, rgba);
      png.data = Buffer.from(rgba.buffer);
      const output = sequence ? path.join(destination, `${String(i).padStart(4, '0')}.png`) : destination;
      await atomicWrite(output, PNG.sync.write(png));
      frames.push({
        output,
        section: frame.section,
        s: frame.s,
        l: frame.l,
        vehicle: frame.vehicle,
        stats: frame.stats,
      });
    }
    result.render = sequence ? { frames } : frames[0];
  } else if (verb === 'report') {
    result.report = await writeCourseReport(
      course,
      section,
      await outsideContent(opts.get('--out') ?? 'course-report'),
      numberOption(opts, '--step', { min: 0.01, max: 100000 }, 10),
    );
  }
  console.log(JSON.stringify(result));
}
