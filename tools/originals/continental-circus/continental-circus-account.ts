/**
 * CONTINENTAL CIRCUS's read account ([CONTINENTAL CIRCUS road
 * data](../../../docs/originals/continental-circus/road-data.md#its-read-account)): for each table its display routines
 * read, over the eight courses, how many records the conversion placed.
 */
import { accountRow, readAccount, tally } from '../shared/read-account.js';
import { BANK_PERIOD } from './continental-circus-road-colors.js';
import { COMMAND, type LapRecord } from './continental-circus-road.js';
import { THING_TYPE, type ContinentalCircusThing } from './continental-circus-things.js';
import type { Zone } from './continental-circus-zones.js';

/** The commands that place a thing (S 0xC112, 0xC27E, 0xC19E). */
const THING_COMMANDS: readonly number[] = [COMMAND.thing, COMMAND.pitThing, COMMAND.finishThing];

/** A course's sky pictures, its 16 bytes at M 0xDE92: BG1's upper and lower pictures and BG0's band (M 0x7718). */
const SKY_PICTURES = 3;
/**
 * A course's sky colors past its three lines' dry ones (research notes): each line's rain colors, and lines 0 and 1's
 * lightning flash's, which the palette task fades in while it rains (M 0x6F82, 0x71CA, 0x7156).
 */
const WEATHER_COLORS = 3 + 2;
/** The course in which the weather task never rains (S 0xD892), whose rain and lightning colors are not read. */
const RAINLESS = 'BRAZIL';

/** A course as the account counts it. */
export interface AccountCourse {
  readonly name: string;
  /**
   * Its lap's records and length, and those its stream holds before its line, which the race's first lap alone reads,
   * the line `start` positions on from the stream's start.
   */
  readonly records: readonly LapRecord[];
  readonly length: number;
  readonly before: readonly LapRecord[];
  readonly start: number;
  /** Each station's place, its descriptions in their records' order, and those the course lays there, things or bands. */
  readonly stations: readonly {
    readonly at: number;
    readonly addresses: readonly number[];
    readonly laid: readonly number[];
  }[];
  /** Its zones as the zone handler keeps them, each laid over its stretch, and whether the course lays its side piece. */
  readonly zones: readonly { readonly zone: Zone; readonly side: boolean }[];
  /** Its pit lanes laid. */
  readonly pitLanes: number;
  /** Its sky's layers laid, each a picture in its line's dry colors. */
  readonly skyLayers: number;
  /** The road's color groups its lines' words take, and those whose colors the course reads. */
  readonly groups: ReadonlySet<number>;
  readonly groupsRead: ReadonlySet<number>;
}

/**
 * CONTINENTAL CIRCUS's account over its eight `courses`, its descriptions by their addresses (`described`) and the
 * banks' table's words the courses' stripes read (`bankWords`): the things, the sky pictures and colors, the banks
 * along the road, the road's colors, the zones, the pit lanes and the zones' side pieces.
 */
export function continentalCircusAccount(
  courses: readonly AccountCourse[],
  described: (address: number) => ContinentalCircusThing,
  bankWords: ReadonlySet<number>,
) {
  // A thing before a line is placed by a thing the course lays where its place falls on the lap, that draws each of its
  // pictures: the start's signal, which the race shows from its second lap with one more piece.
  const sprites = (address: number) => new Set(described(address).pieces.map((p) => p.sprite));
  const drawnAtItsPlace = (course: AccountCourse, r: LapRecord) =>
    course.stations.some(
      ({ at, laid }) =>
        at === course.length - (course.start - r.at) &&
        laid.some((a) => [...sprites(r.argument)].every((s) => sprites(a).has(s))),
    );
  const of = (records: readonly LapRecord[], commands: readonly number[]) =>
    records.filter((r) => commands.includes(r.command));
  // The records before a line are read in the race's first lap and by no part of the conversion.
  const beforeLine = (commands: readonly number[]) =>
    courses.flatMap((course) => of(course.before, commands).map(() => 'unread' as const));
  // A station's description is placed while one of its address the course lays there is left; one that draws no piece,
  // no band, draws nothing.
  const things = tally(
    [
      ...courses.flatMap((course) =>
        course.stations.flatMap(({ addresses, laid }) => {
          const left = [...laid];
          return addresses.map((a) => {
            const k = left.indexOf(a);
            if (k >= 0) {
              left.splice(k, 1);
              return 'placed' as const;
            }
            const d = described(a);
            return d.type > THING_TYPE.sideFace && !d.pieces.length ? ('empty' as const) : ('unread' as const);
          });
        }),
      ),
      ...courses.flatMap((course) =>
        of(course.before, THING_COMMANDS).map((r) =>
          drawnAtItsPlace(course, r) ? ('placed' as const) : ('unread' as const),
        ),
      ),
    ],
    (key) => key,
  );
  const zones = tally(
    [
      ...courses.flatMap((course) =>
        of(course.records, [COMMAND.zone]).map((r) =>
          course.zones.some(({ zone }) => r.at >= zone.from && r.at <= zone.to) ? 'placed' : 'unread',
        ),
      ),
      ...beforeLine([COMMAND.zone]),
    ],
    (key) => key,
  );
  const pitLanes = tally(
    [
      ...courses.flatMap((course) =>
        of(course.records, [COMMAND.pitLane]).map((_, k) => (k < course.pitLanes ? 'placed' : 'unread')),
      ),
      ...beforeLine([COMMAND.pitLane]),
    ],
    (key) => key,
  );
  const sides = tally(
    courses.flatMap((course) => course.zones.filter(({ zone }) => zone.kind & 0x8000)),
    ({ side }) => (side ? 'placed' : 'unread'),
  );
  const pictures = tally(
    courses.flatMap((course) => Array.from({ length: SKY_PICTURES }, (_, k) => k < course.skyLayers)),
    (laid) => (laid ? 'placed' : 'unread'),
  );
  const skyColors = tally(
    courses.flatMap((course) => [
      ...Array.from({ length: SKY_PICTURES }, (_, k) => (k < course.skyLayers ? 'placed' : 'unread')),
      ...Array.from({ length: course.name === RAINLESS ? 0 : WEATHER_COLORS }, () => 'effect' as const),
    ]),
    (key) => key,
  );
  const banks = tally(
    Array.from({ length: BANK_PERIOD / 4 }, (_, k) => bankWords.has(k)),
    (read) => (read ? 'placed' : 'unread'),
  );
  const groups = tally(
    courses.flatMap((course) => [...course.groups].map((g) => course.groupsRead.has(g))),
    (read) => (read ? 'placed' : 'unread'),
  );
  return readAccount([
    accountRow({ table: 'things', read: 'S 0xC112', ...things }),
    accountRow({ table: 'sky pictures', read: 'M 0x7718', ...pictures }),
    accountRow({ table: 'sky colors', read: 'M 0x6E58', ...skyColors }),
    accountRow({ table: 'banks along the road', read: 'M 0x4E68', ...banks }),
    accountRow({ table: "road's colors", read: 'M 0x6E4A', ...groups }),
    accountRow({ table: 'zones', read: 'S 0xC28A', ...zones }),
    accountRow({ table: 'pit lanes', read: 'S 0xC25E', ...pitLanes }),
    accountRow({ table: "zones' side pieces", read: 'S 0x2F20', ...sides }),
  ]);
}
