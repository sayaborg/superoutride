import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadTextTiles } from '../../src/content/text-tiles-catalog.js';
import { COURSE_INDEX_FIGURES, COURSE_INDEX_MAP, loadCourseIndex } from '../../src/content/course-index.js';
import { COURSE_FIGURES } from '../../src/course/course-figures.js';
import { COURSE_TEXT_LIMITS } from '../../src/course/course-limits.js';
import { CARD, createCardFaces, FACE_TURN } from '../../src/shell/card-face.js';
import { coursePage } from '../../src/shell/course-page.js';
import { drawSmallPrint } from '../../src/shell/small-print.js';
import { createVehicleCard } from '../../src/shell/vehicle-card.js';
import { createPageText } from '../../src/shell/page-sheet.js';
import { classPage } from '../../src/shell/class-page.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../../src/content/vehicle-catalog.js';
import { TEXT_FIELDS } from '../../src/image/text-fields.js';
import { TEXT_CHARACTER_ORDER, TEXT_CHARACTERS } from '../../src/image/text-tiles.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { spriteSetColors } from '../../src/vehicle/vehicle-sprite-set.js';
import { SoftwareSurface, UNWRITTEN } from '../../src/view/software-surface.js';

const content = await readDeliveredContent();
const tiles = await loadTextTiles(content);
const courses = await loadCourseIndex(content);
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const sets = await loadVehicleSpriteSets(content);
const series = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, 40),
);

// A card's face drawn at rest after `steps` over a frame no drawing wrote: it writes every pixel of its card, and none beyond.
function draw(faces, face, steps) {
  const frame = new SoftwareSurface(320, 240);
  frame.clear(UNWRITTEN);
  faces.draw(frame, face, face, CARD.x, CARD.y, steps);
  for (let y = 0; y < frame.height; y++)
    for (let x = 0; x < frame.width; x++) {
      const within = x >= CARD.x && x < CARD.x + CARD.columns * 8 && y >= CARD.y && y < CARD.y + CARD.rows * 8;
      assert.equal(frame.pixels[y * frame.width + x] === UNWRITTEN, !within, `(${x}, ${y}) of the frame`);
    }
  return frame;
}
const same = (a, b) => a.pixels.every((pixel, i) => pixel === b.pixels[i]);
const faceOf = (page) => ({ name: page.title, line: '', dim: false, page });
// The steps at which a page's face `face` has stood for `since` steps.
const at = (face, since) => face * FACE_TURN.steps + since;

test('every character a document may write is drawn, and told apart, in the small print', () => {
  const drawn = new Map();
  for (const character of TEXT_CHARACTER_ORDER) {
    assert.ok(TEXT_CHARACTERS.test(character));
    const surface = new SoftwareSurface(4, 8);
    drawSmallPrint(surface, 0, 0, character, 0x7fff);
    const picture = surface.pixels.join();
    // A small letter is its capital.
    assert.equal(drawn.get(picture) ?? character.toUpperCase(), character.toUpperCase(), character);
    drawn.set(picture, character.toUpperCase());
  }
  assert.throws(() => drawSmallPrint(new SoftwareSurface(4, 8), 0, 0, 'é', 0x7fff), RangeError);
});

test('the plain cards and the longest course the index admits stay within the card', () => {
  const [first] = courses;
  // The longest course the index admits: its name and description, length, stages and figures.
  const { heightMeters, grade, corners, straightMeters, totalHeightMeters, turnRadians, partings, widthMeters, lanes } =
    COURSE_INDEX_FIGURES;
  const longest = Object.freeze({
    ...first,
    name: 'W'.repeat(COURSE_TEXT_LIMITS.nameCodeUnits),
    description: 'WW '
      .repeat(COURSE_TEXT_LIMITS.descriptionCodeUnits)
      .slice(0, COURSE_TEXT_LIMITS.descriptionCodeUnits),
    map: Object.freeze({
      ...first.map,
      lengthMeters: 999999.9,
      checkpoints: Array(COURSE_INDEX_MAP.checkpoints).fill(first.map.start.point),
    }),
    figures: Object.freeze({
      profile: first.figures.profile.map((_, i) => (i % 2 ? heightMeters : -heightMeters)),
      climbMeters: heightMeters,
      steepestGrade: grade,
      corners: { left: corners, right: corners },
      longestStraightMeters: straightMeters,
      tightestRadiusMeters: COURSE_FIGURES.bendRadiusMeters,
      ascentMeters: totalHeightMeters,
      descentMeters: totalHeightMeters,
      turnRadians,
      partings,
      road: {
        widthMeters: { least: widthMeters, most: widthMeters },
        lanes: { least: lanes, most: lanes },
        surfaces: ['PACKED_DIRT', 'KERB', 'ASPHALT'].map((material) => ({ material, readings: 1 })),
      },
    }),
  });
  const faces = createCardFaces(tiles);
  draw(faces, { name: 'W'.repeat(2 * (CARD.columns - 2)), line: 'W'.repeat(CARD.columns), dim: false }, 0);
  const items = Array.from({ length: 13 }, (_, i) => ({ label: 'W'.repeat(16), value: 'W'.repeat(7), selected: !i }));
  draw(faces, { name: 'SETTINGS', line: '', dim: true, items }, 0);
  for (const type of ['CIRCUIT', 'LINEAR']) draw(faces, faceOf(coursePage({ ...longest, type })), 0);
});

test("every delivered course's card says the course alone and fits", () => {
  const faces = createCardFaces(tiles);
  for (const course of courses) {
    const page = coursePage(course);
    assert.equal(page.title, course.name);
    draw(faces, faceOf(page), 0);
  }
});

test("every delivered vehicle's card fits in each of its colors, changeable or not", () => {
  const faces = createCardFaces(tiles);
  for (const vehicle of vehicles)
    for (const changes of [true, false]) {
      const [first, second] = spriteSetColors(vehicle.spriteSet).map((color) =>
        draw(faces, faceOf(createVehicleCard(vehicle, driving)(sets[vehicle.spriteSet.id], { color, changes })), 0),
      );
      // A set of one color has no second to tell apart.
      const names = Object.values(vehicle.listing.visuals.colorNames);
      if (second && new Set(names).size === names.length) assert.ok(!same(first, second), vehicle.compiledVehicle.id);
    }
});

// Texts of `length` characters that between them write every character a document may.
const everyText = (length) =>
  Array.from({ length: Math.ceil(TEXT_CHARACTER_ORDER.length / length) }, (_, i) =>
    Array.from({ length }, (_, k) => TEXT_CHARACTER_ORDER[(i * length + k) % TEXT_CHARACTER_ORDER.length]).join(''),
  );
// `vehicle` with every text of its listing as long as its field, the `i`-th of the texts that write every character.
const longestVehicle = (vehicle, i) => {
  const text = (length) => {
    const texts = everyText(length);
    return texts[i % texts.length];
  };
  const { metadata, visuals } = vehicle.listing;
  return {
    ...vehicle,
    listing: {
      ...vehicle.listing,
      metadata: {
        ...metadata,
        manufacturer: text(TEXT_FIELDS.vehicleName - 11),
        model: text(10),
        period: text(TEXT_FIELDS.period),
        engine: text(TEXT_FIELDS.engine),
        officialLabel: text(TEXT_FIELDS.officialLabel),
        physicsAnchor: { ...metadata.physicsAnchor, modelYear: text(TEXT_FIELDS.modelYear) },
      },
      visuals: {
        ...visuals,
        colorNames: Object.fromEntries(
          spriteSetColors(vehicle.spriteSet).map((color) => [color, 'W'.repeat(TEXT_FIELDS.colorName)]),
        ),
      },
    },
  };
};
const longestCourse = (course, i) => {
  const [names, descriptions] = [COURSE_TEXT_LIMITS.nameCodeUnits, COURSE_TEXT_LIMITS.descriptionCodeUnits].map(
    everyText,
  );
  return { ...course, name: names[i % names.length], description: descriptions[i % descriptions.length] };
};

/**
 * Face `face` of `page` painted on a canvas that keeps where each text stands and draws none: every text stands within
 * the card and over no other, and nothing the page draws covers one. The texts.
 */
function textsOf(name, page, face) {
  const texts = [],
    surface = new SoftwareSurface(CARD.columns * 8, CARD.rows * 8);
  surface.clear(UNWRITTEN);
  const place = (width, height) => (x, y, line) => {
    if (line.trim() === '') return;
    const box = { x, y, width: width * line.length - 1, height, line };
    assert.ok(x >= 0 && y >= 0 && x + box.width <= surface.width && y + height <= surface.height, `${name}: ${line}`);
    for (const text of texts) assert.ok(apart(box, text), `${name}: ${line} over ${text.line}`);
    texts.push(box);
  };
  const apart = (a, b) =>
    a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
  const normal = place(8, 8);
  page.paint(
    {
      surface,
      mainColor: (palette) => tiles.mainColor(palette),
      fill: ({ x, y, width, height }, color) => {
        for (let row = y; row < y + height; row++) surface.fillSpan(row, x, x + width - 1, color);
      },
      write: (column, row, line) => normal(column * 8, row * 8, line),
      ink: place(8, 7),
      small: place(4, 5),
      ornate: normal,
    },
    face,
  );
  for (const text of texts) {
    for (let y = text.y; y < text.y + text.height; y++)
      for (let x = text.x; x < text.x + text.width; x++)
        assert.equal(surface.pixels[y * surface.width + x], UNWRITTEN, `${name}: a picture over ${text.line}`);
  }
  return texts.map(({ line }) => line);
}

// Lines broken at spaces and small letters aside.
const plain = (text) => text.replaceAll(' ', '').toUpperCase();
/** Every face of `page` holds its texts clear of one another, and each of `said` is whole on one of them. */
function saysAll(name, page, said) {
  const faces = Array.from({ length: page.faces }, (_, face) => plain(textsOf(name, page, face).join('')));
  for (const text of said)
    assert.ok(
      faces.some((written) => written.includes(plain(text))),
      `${name}: ${text}`,
    );
}

test('a card of the longest texts writes each of them whole: no text over another, under a picture or cut', () => {
  courses.forEach((course, i) => {
    const longest = longestCourse(course, i);
    saysAll(course.id, coursePage(longest), [longest.name, longest.description]);
  });
  vehicles.forEach((delivered, i) => {
    const vehicle = longestVehicle(delivered, i),
      color = spriteSetColors(vehicle.spriteSet)[0],
      { metadata, visuals } = vehicle.listing;
    saysAll(
      vehicle.compiledVehicle.id,
      createVehicleCard(vehicle, driving)(sets[vehicle.spriteSet.id], { color, changes: true }),
      [metadata.physicsAnchor.modelYear, metadata.officialLabel, metadata.engine, visuals.colorNames[color]],
    );
  });
});

test('every delivered card says all it has to say, on as many faces as that takes', () => {
  // What each subject's own data holds, said here without the pages' own lists.
  for (const course of courses) {
    const { figures } = course;
    saysAll(course.id, coursePage(course), [
      course.name,
      course.description,
      `LENGTH${(course.map.lengthMeters / 1000).toFixed(3)}`,
      ...[
        'TYPE',
        'GRID',
        'WIDTH',
        'LANES',
        'SURFACE',
        'FORKS',
        'CORNERS',
        'TURNING',
        'RADIUS',
        'GRADE',
        'CLIMB',
        'UP/DOWN',
      ],
      `STRAIGHT${Math.round(figures.longestStraightMeters)}`,
    ]);
  }
  for (const vehicle of vehicles) {
    const { mechanics } = vehicle,
      color = spriteSetColors(vehicle.spriteSet)[0];
    const figure = (value) => String(Number(value.toPrecision(4)));
    saysAll(
      vehicle.compiledVehicle.id,
      createVehicleCard(vehicle, driving)(sets[vehicle.spriteSet.id], { color, changes: true }),
      [
        `MASS${figure(mechanics.mass)}`,
        `DRAG${figure(mechanics.quadraticDrag)}`,
        `YAW I${figure(mechanics.yawInertia)}`,
        ...mechanics.powertrain.gearRatios.map(figure),
        ...['DISP', 'COMP', 'IDLE', 'REDLINE', 'POWER', 'TORQUE', 'DRIVE', 'L/W/H', 'BRAKE', 'FINAL', 'CG HT'],
      ],
    );
  }
  const vehicleOf = (id) => vehicles.find((v) => v.compiledVehicle.id === id);
  for (const { id, classes } of series.series)
    for (const runClass of classes) {
      const offered = runClass.courses.map((road) => courses.find((course) => course.id === road.course));
      saysAll(
        `${id}/${runClass.id}`,
        classPage(runClass, offered[0] ? offered : null, vehicleOf, (set) => sets[set]),
        [
          runClass.title,
          ...offered.flatMap((course) => (course ? [course.name] : [])),
          ...['COURSE', 'VEHICLE', 'START', 'RIVALS', 'TRAFFIC', 'CLOCK'],
          ...Object.entries(runClass.rankLimits).map(([gate, rank]) => `TOP ${rank} AT ${gate}`),
          ...runClass.courses.flatMap((road) =>
            runClass.courses.length > 1
              ? []
              : (road.traffic ?? []).flatMap((group) =>
                  group.vehicles.flatMap((v) => (v === null ? [] : [vehicleOf(v).listing.metadata.model])),
                ),
          ),
        ],
      );
    }
});

test('rows a column has no room for go on on the next face, a broken fact with its label, a shorter column staying', () => {
  const fact = (label, value) => ({ label, value });
  const column = (facts, x) => ({ facts, x, y: 16, width: 60, label: 20, rows: 2 });
  const text = createPageText({
    title: 'T',
    line: [],
    columns: [
      column([fact('A', '1'), fact('B', 'AAAAAAAAAA BBBBBBBBBB'), fact('C', '3')], 0),
      column([fact('D', '4')], 100),
    ],
  });
  const page = { faces: text.faces, paint: (canvas, face) => text.paint(canvas, face) };
  assert.equal(page.faces, 2);
  assert.deepEqual(textsOf('page', page, 0), ['T', 'A', '1', 'B', 'AAAAAAAAAA', 'D', '4']);
  assert.deepEqual(textsOf('page', page, 1), ['T', 'B', 'BBBBBBBBBB', 'C', '3', 'D', '4']);
});

test('the drive a card names is the wheels the physics drives, however small their share', () => {
  const [vehicle] = vehicles;
  const drive = (frontDriveTorqueFraction) =>
    textsOf(
      'drive',
      createVehicleCard({ ...vehicle, mechanics: { ...vehicle.mechanics, frontDriveTorqueFraction } }, driving)(null, {
        color: 'none',
        changes: false,
      }),
      0,
    ).find((text) => /^[RFA]WD$/.test(text));
  assert.deepEqual([0, 0.004, 0.996, 1].map(drive), ['RWD', 'AWD', 'AWD', 'FWD']);
});

test("a vehicle's free revving is computed once for all its colors", () => {
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  let reads = 0;
  const counted = new Proxy(driving, { get: (target, key) => (reads++, target[key]) });
  const card = createVehicleCard(vehicle, counted);
  const [first, second] = spriteSetColors(vehicle.spriteSet).map((color) => card(null, { color, changes: true }));
  const before = reads;
  const rpm = first.sound(200).powertrain.engineRpm;
  assert.ok(reads > before);
  const after = reads;
  assert.equal(second.sound(200).powertrain.engineRpm, rpm);
  assert.equal(reads, after);
});

test('a card holds the one face it shows: it is painted as it changes, and what it showed before is not kept', () => {
  // The tiles' encoding of the name is asked for once a painting.
  let painted = 0;
  const counting = {
    encode: (line, font, row) => (row === 0 && painted++, tiles.encode(line, font, row)),
    paint: (...args) => tiles.paint(...args),
    mainColor: (palette) => tiles.mainColor(palette),
  };
  const faces = createCardFaces(counting),
    frame = new SoftwareSurface(320, 240),
    card = {};
  const show = (name) => faces.draw(frame, card, { name, line: '', dim: false }, CARD.x, CARD.y);
  for (const name of ['A', 'A', 'B', 'B', 'A']) show(name);
  assert.equal(painted, 3);
});

test('a page with several faces turns them by line thinning, each row the face before or the face that comes', () => {
  const faces = createCardFaces(tiles);
  const page = {
    title: 'TURNING',
    faces: 2,
    paint: (canvas, face) => canvas.fill({ x: 0, y: 40, width: 224, height: 80 }, face + 1),
  };
  const before = draw(faces, faceOf(page), FACE_TURN.steps - 1),
    after = draw(faces, faceOf(page), at(1, FACE_TURN.thin));
  assert.ok(!same(before, after));
  const thinning = draw(faces, faceOf(page), at(1, FACE_TURN.thin / 2 - 1));
  let [old, next] = [0, 0];
  for (let y = CARD.y; y < CARD.y + CARD.rows * 8; y++) {
    const row = (frame) => frame.pixels.subarray(y * 320, (y + 1) * 320).join();
    if (row(before) === row(after)) continue;
    assert.ok([row(before), row(after)].includes(row(thinning)), `row ${y} is one face's`);
    if (row(thinning) === row(after)) next++;
    else old++;
  }
  assert.ok(old > 0 && next > 0);
  // After the last face the first comes again; a dimmed card shows its first face, still.
  assert.ok(same(draw(faces, faceOf(page), at(page.faces, FACE_TURN.thin)), draw(faces, faceOf(page), FACE_TURN.thin)));
});

test("a vehicle's card at rest in focus turns its picture and revs its engine", () => {
  const faces = createCardFaces(tiles);
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  const page = createVehicleCard(vehicle, driving)(sets[vehicle.spriteSet.id], {
    color: spriteSetColors(vehicle.spriteSet)[0],
    changes: true,
  });
  assert.equal(page.faces, 1);
  const still = draw(faces, faceOf(page), 0);
  const moved = (steps) => {
    const shown = draw(faces, faceOf(page), steps);
    let count = 0;
    for (let i = 0; i < still.pixels.length; i++) if (still.pixels[i] !== shown.pixels[i]) count++;
    return count;
  };
  // Full throttle from 1.5 s: past a turn's sixteenth the picture has turned, and the engine stands on the graph.
  const turned = moved(120);
  // Five whole turns of the picture later it stands as at rest again, while the free revving, repeating its second
  // turn of 6 s, stands 2 s into it at full throttle once more: the engine's line and marks alone.
  const revving = moved(5 * 64 * 6);
  assert.ok(revving > 0 && revving < turned);
});
