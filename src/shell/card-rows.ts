import { TEXT_PALETTES, TEXT_TILE_SIZE } from '../image/text-tiles.js';
import type { TilePicture } from '../image/tile-picture.js';
import type { MenuCommand } from '../input/menu-input.js';
import { THINNING_STEPS, thinLines } from '../view/line-thinning.js';
import { drawPlaneRow, fixedPoint, type PlaneRow } from '../view/scaled-plane.js';
import { UNWRITTEN, type SoftwareSurface } from '../view/software-surface.js';
import type { TextLayer } from '../view/text-layer.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import { CARD, type CardFaces, type CardPage } from './card-face.js';
import { SCREEN_BACKGROUND, writeCentred } from './menu.js';
import type { MenuResponse, Screen } from './screen-host.js';

/** Fixed steps (60 a second) each motion takes (K, 2026-11-09: the demo K saw, "for now"). */
export const CARD_STEPS = Object.freeze({ slide: 10, shake: 12, thin: THINNING_STEPS, zoom: 24, hold: 30, rest: 30 });
/** SELECT SERIES shows the series pictures at this scale: the focus picture the size of a card. */
export const SERIES_SCALE = 0.7;
/** The series pictures' pitch on the scaled plane: a picture and a clear tile, 41 tiles. */
const SERIES_PITCH = 41 * 8;
/** The fixed point the series plane scales about: the focus picture covers a card at 0.7 and the frame at 1. */
export const ZOOM_CENTRE = Object.freeze({
  x: fixedPoint(CARD.x, SERIES_SCALE),
  y: fixedPoint(CARD.y, SERIES_SCALE),
});
/** The shake's reach: this share of the row's pitch. */
const SHAKE = 0.06;
/** TITLE's PRESS START row, and its blink: shown this many fixed steps, then hidden as many as the second. */
const PRESS_START_ROW = 28;
const BLINK = Object.freeze({ on: 32, off: 16 });
/** The path's row, the frame's last, a plain band, and its root: the game, the top of every path. */
const PATH_ROW = 29;
/** The band's dark RGB555 color (2, 2, 4). */
const PATH_GROUND = (2 << 10) | (2 << 5) | 4;
export const PATH_ROOT = 'SUPER OUTRIDE';
/** The path's separator and the mark that stands for its part cut on the left. */
const PATH = Object.freeze({ separator: '>', cut: '..' });

/**
 * The path's line for `levels` (the choices above the row, from the root) and the card in focus, in full, as the text
 * grid's `columns` hold it: longer, its left is cut and marked. Its parts in order, each with what it is.
 */
export function pathLine(
  levels: readonly string[],
  focus: string,
  columns = 40,
): readonly { readonly text: string; readonly part: 'cut' | 'levels' | 'focus' }[] {
  const head = levels.map((level) => level + PATH.separator).join('');
  if (head.length + focus.length <= columns)
    return [
      { text: head, part: 'levels' },
      { text: focus, part: 'focus' },
    ].filter((piece) => piece.text.length > 0) as { text: string; part: 'levels' | 'focus' }[];
  const room = columns - PATH.cut.length - focus.length;
  return [
    { text: PATH.cut, part: 'cut' },
    ...(room > 0 ? [{ text: head.slice(head.length - room), part: 'levels' as const }] : []),
    { text: room >= 0 ? focus : focus.slice(-room), part: 'focus' },
  ];
}

/** A card of a row: its face, and what UP/DOWN and CONFIRM do on it. */
export interface Card {
  readonly name: string;
  /** The one line under the name, read as the card is drawn. */
  line?(): string;
  /**
   * SELECT SERIES' card: the series' picture, drawn on the scaled plane; absent on FREE PLAY's card, which shows the
   * main picture there, its clear parts showing the demo behind at 1:1: FREE PLAY has no world of its own (K,
   * 2026-11-09 and 2026-11-19).
   */
  readonly picture?: TilePicture;
  /** It offers nothing: dimmed, and CONFIRM denies. */
  readonly dim?: boolean;
  /** CONFIRM denies, the card shown as it is: a series without a document yet. */
  readonly deny?: boolean;
  /** UP (+1) or DOWN (-1) changes the card's value; whether it changed. */
  change?(by: -1 | 1): boolean;
  /** CONFIRM's action and what it did. */
  confirm?(): MenuResponse;
  /** The card came to rest in focus; the returned function is called when focus or the row leaves it. */
  focus?(): () => void;
  /**
   * A list card's entries (K, 2026-11-11: settings are completed within one card): UP and DOWN choose an entry, LEFT and
   * RIGHT change its value (`change`), CONFIRM does its action, else the card's; an entry's `focus` runs while it rests
   * chosen. Each is drawn as its name and its line, the value.
   */
  readonly items?: readonly Card[];
  /** A page card's page, read as the card is drawn, in place of its name and line; its words rise at rest in focus. */
  page?(): CardPage;
}

/**
 * What a row stands on: a series' picture (its world); the main world (null), the attract demo behind the main
 * picture; or the demo alone (`DEMO`), as SELECT SERIES stands while the main picture is FREE PLAY's card on the scaled
 * plane (K, 2026-11-19).
 */
export type World = TilePicture | null | typeof DEMO;
/** The attract demo alone, the main world without its picture. */
export const DEMO = 'demo';

/** A row of cards, TITLE's PRESS START or SELECT SERIES' pictures, standing on its world. */
export interface CardRow {
  readonly kind: 'title' | 'cards' | 'series';
  /** What the row stands on. */
  readonly world: World;
  readonly cards: readonly Card[];
  /** The card in focus when the row is shown. */
  readonly initial: number;
  /** A list card's entry chosen when the row is shown; the first by default. */
  readonly initialItem?: number;
  /** The choices above the row, from `PATH_ROOT`: the path the bottom row shows before the card in focus. */
  readonly path?: readonly string[];
  /** BACK's action and what it did; absent does nothing. */
  back?(): MenuResponse | null;
  /** The row has rested on the card `index` for `CARD_STEPS.rest`. */
  rested?(index: number): void;
  /** LEFT or RIGHT has moved the focus away. */
  moved?(): void;
}

/**
 * What the main world shows: the attract demo behind the main picture, 40×30 tiles, whose clear parts show the demo
 * (`mainPicture`).
 */
export interface MainWorld {
  /** Draw the demo once a frame into the scene layer, under the logical one; false when there is none to show. */
  draw(): boolean;
  /** Write the demo's line, on TITLE alone. */
  write(text: TextLayer): void;
  /** TITLE's LEFT, RIGHT, UP or DOWN, which the demo takes in silence. */
  steer(command: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN'): void;
  tick(): void;
  enter(): void;
  leave(): void;
  readonly picture: TilePicture;
}

/** How a row is reached: line thinning, the zoom into or out of a series, or at once. */
export type RowChange = 'thin' | 'zoom-in' | 'zoom-out' | 'cut';

type View = { readonly row: CardRow; index: number; item: number } | null;
const viewOf = (row: CardRow): View => ({ row, index: row.initial, item: row.initialItem ?? 0 });
/** What rests in focus in `view`: a list card's chosen entry, else the card. */
const unitOf = (view: View): Card | undefined => {
  if (!view) return undefined;
  const card = view.row.cards[view.index];
  return card?.items ? card.items[view.item] : card;
};
/** A motion that takes `CARD_STEPS` of its kind. */
type Motion =
  | { readonly kind: 'slide' | 'shake'; readonly direction: -1 | 1; steps: number }
  | { readonly kind: 'thin'; readonly from: View; steps: number }
  | { readonly kind: 'zoom'; readonly row: CardRow; readonly index: number; readonly to: number; steps: number }
  | { readonly kind: 'hold'; steps: number };
/** What the screen turns to at once, before the motion queued after it. */
type Turn = { readonly kind: 'set'; readonly world: World; readonly view: View };

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The selection's one screen ([Browser](../../docs/specifications/browser.md#card-rows)): every row of cards, from
 * TITLE to SELECT VEHICLE, in its world. LEFT and RIGHT choose a card, a row of three or more wrapping and one of one
 * or two shaking at its ends; UP and DOWN change the focus card's value; CONFIRM and BACK do the card's and the row's
 * actions. A row gives way to the next in its world by line thinning, the background transitions' one rule; only
 * entering or leaving a series zooms its picture on the one scaled plane, between 0.7 and 1. While a motion runs, the
 * last command waits and acts when it ends. The main world draws the attract demo, advanced while it shows, behind the
 * main picture; on SELECT SERIES, and while a series is zoomed into or out of, the main picture is FREE PLAY's card on
 * the scaled plane and the demo shows behind the plane at 1:1, as a board's layers stand (K, 2026-11-19).
 */
export function createCardRows(
  frame: SoftwareSurface,
  text: TextLayer,
  present: () => void,
  faces: CardFaces,
  main: MainWorld,
  initial: CardRow,
  sound: (engine: CompetitorObservation) => void,
  pause: () => MenuResponse | null,
) {
  let world: World = initial.world,
    view: View = viewOf(initial),
    // The motion under way, and what waits behind it.
    motion: Motion | null = null,
    queue: (Motion | Turn)[] = [],
    pending: MenuCommand | null = null,
    rest = 0,
    release: (() => void) | null = null,
    focused: Card | null = null,
    blink = 0;
  const scratch = new Uint16Array(frame.pixels.length);
  // What is heard of the card in focus at rest: its page's sound.
  const heard = () => {
    const page = motion === null && rest > 0 ? unitOf(view)?.page?.() : undefined;
    return page?.sound?.bind(page);
  };
  const settle = () => {
    const card = motion === null ? unitOf(view) : undefined;
    if (card === focused) return;
    release?.();
    [release, focused] = [card?.focus?.() ?? null, card ?? null];
  };
  const unfocus = () => {
    release?.();
    [release, focused] = [null, null];
  };
  const begin = (...next: (Motion | Turn)[]) => {
    queue.push(...next);
    rest = 0;
    unfocus();
    if (!motion) advance();
  };
  // The motion that waits next, the turns before it taken at once; none when nothing waits.
  const advance = () => {
    motion = null;
    while (!motion && queue.length > 0) {
      const next = queue.shift()!;
      if (next.kind === 'set') [world, view] = [next.world, next.view];
      else motion = next;
    }
  };
  // What each command does on the row in view, a table per kind of row: a command absent does nothing.
  type Commands = Partial<Record<MenuCommand, () => MenuResponse | null>>;
  const steer = (command: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') => () => (main.steer(command), null);
  // TITLE: CONFIRM is its card's; the arrows steer the demo, in silence.
  const titleCommands = (card: Card | undefined): Commands => ({
    CONFIRM: () => card?.confirm?.() ?? null,
    LEFT: steer('LEFT'),
    RIGHT: steer('RIGHT'),
    UP: steer('UP'),
    DOWN: steer('DOWN'),
  });
  // A list card takes every command: LEFT and RIGHT change the chosen entry, UP and DOWN choose another.
  const listCommands = (shown: NonNullable<View>, card: Card, items: readonly Card[]): Commands => {
    const item = items[shown.item]!;
    const change = (by: -1 | 1) => () => (item.change?.(by) ? 'move' : null);
    const choose = (by: -1 | 1) => () => {
      const next = shown.item + by;
      if (next < 0 || next >= items.length) return null;
      shown.item = next;
      return 'move';
    };
    return {
      LEFT: change(-1),
      RIGHT: change(1),
      UP: choose(-1),
      DOWN: choose(1),
      CONFIRM: () => item.confirm?.() ?? card.confirm?.() ?? null,
      BACK: () => shown.row.back?.() ?? null,
    };
  };
  // A row of cards: LEFT and RIGHT choose a card, wrapping a row of three or more and shaking one of one or two at its
  // ends; UP and DOWN change the card's value; CONFIRM is the card's, denied on one that offers nothing.
  const rowCommands = (shown: NonNullable<View>, card: Card | undefined): Commands => {
    const { row } = shown;
    const move = (direction: -1 | 1) => () => {
      const count = row.cards.length,
        next = shown.index + direction;
      if (count < 3 && (next < 0 || next >= count)) {
        begin({ kind: 'shake', direction, steps: 0 });
        return null;
      }
      shown.index = (next + count) % count;
      row.moved?.();
      begin({ kind: 'slide', direction, steps: 0 });
      return row.kind === 'series' ? 'slide' : 'move';
    };
    const change = (by: -1 | 1) => () => (card?.change?.(by) ? 'move' : null);
    return {
      LEFT: move(-1),
      RIGHT: move(1),
      UP: change(1),
      DOWN: change(-1),
      CONFIRM: () => (!card ? null : card.dim || card.deny ? 'deny' : (card.confirm?.() ?? null)),
      BACK: () => row.back?.() ?? null,
    };
  };
  const act = (command: MenuCommand): MenuResponse | null => {
    if (!view) return null;
    // PAUSE opens SETTINGS from any row, and closes it again (K, 2026-11-19).
    if (command === 'PAUSE') return pause();
    const card = view.row.cards[view.index];
    const commands =
      view.row.kind === 'title'
        ? titleCommands(card)
        : card?.items
          ? listCommands(view, card, card.items)
          : rowCommands(view, card);
    return commands[command]?.() ?? null;
  };

  // A world that is a series' picture.
  const pictured = (at: World): at is TilePicture => at !== null && at !== DEMO;
  // The world behind the rows: the series' picture, or the attract demo, with the main picture over it in the main world.
  // The demo itself lies in the scene layer, which shows wherever `ground` leaves the frame unwritten.
  const drawWorld = (target: SoftwareSurface, at: World, ground: number) => {
    if (pictured(at)) return at.draw(target, 0, 0);
    target.clear(ground);
    if (at === null) main.picture.draw(target, 0, 0);
  };
  // The world a row shown in a motion stands on: its own, or the screen's while none is shown.
  const under = (shown: View) => (shown ? shown.row.world : world);
  const planeRow = (row: CardRow): PlaneRow => ({
    pictures: row.cards.map((card) => card.picture ?? main.picture),
    pitch: SERIES_PITCH,
    wrap: row.cards.length >= 3,
    dim: (index) => row.cards[index]!.dim === true,
  });
  // The shift of the row in whole pixels from a slide or shake under way.
  const shiftOf = (moving: Motion | null, pitch: number) => {
    if (moving?.kind === 'slide')
      return Math.round(moving.direction * pitch * (1 - easeOut(moving.steps / CARD_STEPS.slide)));
    if (moving?.kind === 'shake')
      return Math.round(-moving.direction * SHAKE * pitch * Math.sin((Math.PI * moving.steps) / CARD_STEPS.shake));
    return 0;
  };
  // A row over its world, as it stands or slides.
  const drawRow = (target: SoftwareSurface, shown: View, moving: Motion | null) => {
    if (!shown) return;
    const { row, index } = shown;
    if (row.kind === 'title') {
      text.clear();
      main.write(text);
      if (blink % (BLINK.on + BLINK.off) < BLINK.on)
        writeCentred(text, PRESS_START_ROW, 'PRESS START', TEXT_PALETTES.YELLOW);
      return text.draw(target);
    }
    if (row.kind === 'series') {
      drawPlaneRow(
        target,
        planeRow(row),
        index,
        SERIES_SCALE,
        ZOOM_CENTRE,
        shiftOf(moving, SERIES_PITCH * SERIES_SCALE),
      );
      return drawPath(target, shown);
    }
    const shift = shiftOf(moving, CARD.pitch),
      count = row.cards.length;
    for (let offset = -2; offset <= 2; offset++) {
      let at = index + offset;
      if (count >= 3) at = ((at % count) + count) % count;
      else if (at < 0 || at >= count) continue;
      if (count >= 3 && Math.abs(offset) > (count - 1) / 2 + 1) continue;
      const card = row.cards[at]!;
      faces.draw(
        target,
        card,
        {
          name: card.name,
          line: card.line?.() ?? '',
          dim: card.dim === true,
          ...(card.items && {
            items: card.items.map((item, i) => ({
              label: item.name,
              value: item.line?.() ?? '',
              selected: at === index && i === shown.item,
            })),
          }),
          ...(card.page && { page: card.page() }),
        },
        CARD.x + offset * CARD.pitch + shift,
        CARD.y,
        // The card in focus has rested this long; any motion holds it at none.
        offset === 0 ? rest : 0,
      );
    }
    drawPath(target, shown);
  };
  // The path's row: a plain band across the frame, the path over it, the card in focus last in YELLOW.
  const drawPath = (target: SoftwareSurface, shown: View) => {
    const levels = shown?.row.path;
    if (!shown || !levels) return;
    target.pixels.fill(
      PATH_GROUND,
      PATH_ROW * TEXT_TILE_SIZE * target.width,
      (PATH_ROW + 1) * TEXT_TILE_SIZE * target.width,
    );
    text.clear();
    let column = 0;
    for (const piece of pathLine(levels, unitOf(shown)?.name ?? '')) {
      const palette =
        piece.part === 'focus' ? TEXT_PALETTES.YELLOW : piece.part === 'cut' ? TEXT_PALETTES.DARK : TEXT_PALETTES.WHITE;
      text.write(column, PATH_ROW, piece.text, palette);
      column += piece.text.length;
    }
    text.draw(target);
  };

  const screen: Screen & {
    go(row: CardRow, change: RowChange): void;
    enter(row: CardRow): void;
    readonly row: CardRow | null;
    readonly index: number;
    readonly item: number;
    readonly resting: boolean;
  } = {
    live: false,
    /** A vehicle's card at rest in focus revs its engine, which is heard. */
    get vehicleDriven() {
      return heard() !== undefined;
    },
    get wallpaper() {
      return motion === null && pictured(world) ? world : null;
    },
    get row() {
      return view?.row ?? null;
    },
    get index() {
      return view?.index ?? 0;
    },
    /** A list card's chosen entry. */
    get item() {
      return view?.item ?? 0;
    },
    /** Whether no motion runs. */
    get resting() {
      return motion === null;
    },
    command(command: MenuCommand): MenuResponse | null {
      if (motion) {
        pending = command;
        return null;
      }
      return act(command);
    },
    tick(): MenuResponse | null {
      blink++;
      // The main world's demo runs while it shows.
      if (!pictured(world) || motion?.kind === 'zoom') main.tick();
      if (motion) {
        if (++motion.steps >= CARD_STEPS[motion.kind]) advance();
        if (motion) return null;
        // The motion has ended: the card in focus settles, and the command held over it acts.
        settle();
        const command = pending;
        pending = null;
        return command ? act(command) : null;
      }
      settle();
      if (view && ++rest === CARD_STEPS.rest) view.row.rested?.(view.index);
      const engine = heard();
      if (engine) sound(engine(rest));
      return null;
    },
    render() {
      // The demo is drawn once, whatever stands on it this frame.
      const worlds: readonly World[] =
        motion?.kind === 'zoom' ? [DEMO] : [under(view), ...(motion?.kind === 'thin' ? [under(motion.from)] : [])];
      const ground = !worlds.every(pictured) && main.draw() ? UNWRITTEN : SCREEN_BACKGROUND;
      if (motion?.kind === 'zoom') {
        drawWorld(frame, DEMO, ground);
        const t = easeInOut(motion.steps / CARD_STEPS.zoom),
          scale = motion.to === 1 ? SERIES_SCALE + (1 - SERIES_SCALE) * t : 1 - (1 - SERIES_SCALE) * t;
        drawPlaneRow(frame, planeRow(motion.row), motion.index, scale, ZOOM_CENTRE, 0);
        drawPath(frame, { row: motion.row, index: motion.index, item: 0 });
      } else if (motion?.kind === 'thin') {
        drawWorld(frame, under(motion.from), ground);
        drawRow(frame, motion.from, null);
        scratch.set(frame.pixels);
        drawWorld(frame, under(view), ground);
        drawRow(frame, view, null);
        thinLines(frame.pixels, scratch, frame.width, frame.height, motion.steps / CARD_STEPS.thin);
      } else {
        drawWorld(frame, under(view), ground);
        drawRow(frame, view, motion);
      }
      present();
    },
    leave() {
      unfocus();
      main.leave();
    },
    /** Show `row` at once, as the selection is entered from outside: from a run, or the page's start. */
    enter(row: CardRow) {
      [world, view, motion, queue, pending, rest] = [row.world, viewOf(row), null, [], null, 0];
      unfocus();
      main.enter();
    },
    /** Go on to `row`: by line thinning within a world, by the zoom into or out of a series, or at once. */
    go(row: CardRow, change: RowChange) {
      const next: View = viewOf(row);
      if (change === 'cut') return begin({ kind: 'set', world: row.world, view: next });
      if (change === 'thin')
        return begin({ kind: 'set', world: row.world, view: next }, { kind: 'thin', from: view, steps: 0 });
      if (change === 'zoom-in')
        return begin(
          { kind: 'zoom', row: view!.row, index: view!.index, to: 1, steps: 0 },
          { kind: 'set', world: row.world, view: null },
          { kind: 'hold', steps: 0 },
          { kind: 'set', world: row.world, view: next },
          { kind: 'thin', from: null, steps: 0 },
        );
      // Out of a series: the row thins away to its picture, which shrinks back into SELECT SERIES.
      return begin(
        { kind: 'set', world, view: null },
        { kind: 'thin', from: view, steps: 0 },
        { kind: 'zoom', row, index: row.initial, to: SERIES_SCALE, steps: 0 },
        { kind: 'set', world: row.world, view: next },
      );
    },
  };
  return screen;
}
