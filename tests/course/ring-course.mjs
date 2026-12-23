import { normalizeCoursePositions } from '../../tools/authoring/course-joints.ts';
import { racingLineDocument, racingLineStations } from '../../src/content/racing-line.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { COURSE_DOCUMENT_VERSION } from '../../src/course/course-document.js';

/** The ring's lanes' width and its ground's beside them. */
export const RING_LANE = 5;
export const RING_RUNOFF = 8;

/**
 * The tests' one made course, a flat circuit of three Sections `sector-1` to `sector-3`: Section `k` (from 0) a 200 m
 * straight `s<k>` and a 120° right arc `c<k>` of 80 m radius, two lanes `a` and `b` about its centre line and asphalt
 * 8 m beyond them; the start gate in the first, its 16 slots 6 m apart from 150 m into it; a checkpoint ending the first
 * two, the finish the third. `change` edits the document into a test's own.
 */
export function ringDocument(change = () => {}) {
  const document = {
    format: 'superoutride.course',
    version: COURSE_DOCUMENT_VERSION,
    kind: 'CIRCUIT',
    maxLaps: 3,
    bearing: 0,
    sections: [0, 1, 2].map((k) => ({
      id: `sector-${k + 1}`,
      plan: [
        { kind: 'straight', id: `s${k}`, length: 200 },
        { kind: 'arc', id: `c${k}`, length: (80 * Math.PI * 120) / 180, radius: 80, turn: 'right' },
      ],
      profile: [
        { at: { joint: `s${k}`, offset: 0 }, y: 0, curveLength: 0 },
        { at: { joint: 'end', offset: 0 }, y: 0, curveLength: 0 },
      ],
      lanes: ['a', 'b'].map((id) => ({ kind: 'lane', id, width: RING_LANE })),
      centerLane: 'a',
      centerLateral: -RING_LANE / 2,
      boundaries: [],
      strips: [
        {
          kind: 'strip',
          start: { joint: `s${k}`, offset: 0 },
          end: { joint: 'end', offset: 0 },
          left: { lane: 'a', side: 'left', offset: -RING_RUNOFF },
          right: { lane: 'b', side: 'right', offset: RING_RUNOFF },
          color: 12683,
          material: 'ASPHALT',
        },
      ],
      sprites: [],
      crossings: [],
      environments: [
        {
          at: { joint: `s${k}`, offset: 0 },
          name: 'RING',
          background: { image: 'tsukuba-sky', horizonY: 320, yawOrigin: 0 },
          window: null,
          transition: 0,
        },
      ],
      weather: [],
      gates: [
        k === 2
          ? { kind: 'finish', id: 'RING-FINISH', at: { joint: 'end', offset: 0 } }
          : { kind: 'checkpoint', id: `RING-CP${k + 1}`, at: { joint: 'end', offset: 0 } },
      ],
      parting: null,
      exit: { lane: 'a' },
    })),
  };
  placeStart(document, 0);
  change(document);
  return normalizeCoursePositions(document).document;
}

/** Puts the ring's start gate in Section `k` (from 0), and in no other. */
export function placeStart({ sections }, k) {
  for (const section of sections) section.gates = section.gates.filter((gate) => gate.kind !== 'start');
  sections[k].gates.unshift({
    kind: 'start',
    grid: Array.from({ length: 16 }, (_, slot) => ({
      at: { joint: `s${k}`, offset: 150 - 6 * slot },
      lateral: { lane: slot % 2 ? 'b' : 'a', side: 'center', offset: 0 },
    })),
    bikeGrid: null,
  });
}

/** `content` delivering the course documents of `documents`, by ID, beside its own; one added later is delivered too. */
export function withCourses(content, documents) {
  const [template] = content.files.course.values();
  return {
    ...content,
    get files() {
      const added = Object.keys(documents).map((id) => [id, { ...template, id }]);
      return { ...content.files, course: new Map([...content.files.course, ...added]) };
    },
    bytes: async (kind, id) =>
      kind === 'course' && Object.hasOwn(documents, id)
        ? new TextEncoder().encode(JSON.stringify(documents[id]))
        : content.bytes(kind, id),
  };
}

/**
 * `content` delivering a racing line of `course`, a made course, which nothing measures one for: its centre lane's
 * centre.
 */
export function withCentreLine(content, course) {
  const line = racingLineDocument(course, '0'.repeat(64), {
    laterals: new Map(
      course.sections.map((section) => [
        section.id,
        racingLineStations(section).map((s) => courseBoundaryAt(section.lanes.center.center, s)),
      ]),
    ),
    lengthWeight: 0,
    vehicles: [],
  });
  const lines = content.files['racing-line'];
  const entry = { ...lines.values().next().value, id: course.id };
  return {
    ...content,
    files: { ...content.files, 'racing-line': new Map([...lines, [course.id, entry]]) },
    json: (kind, id) => (kind === 'racing-line' && id === course.id ? line : content.json(kind, id)),
  };
}
