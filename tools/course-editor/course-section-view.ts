import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import type { CourseElement, ResolvedLine, SectionStructure } from '../authoring/course-structure.js';
import { stripColor } from './course-plan-view.js';

const MARGIN = { left: 12, right: 12, top: 16, bottom: 40 };
const ROW = 12;

/** A resolved line's lateral at `s`, read as the course reads a Boundary; null outside it. */
function lateralAt(line: ResolvedLine | undefined, s: number): number | null {
  if (!line?.length || s < line[0]!.s || s > line.at(-1)!.s) return null;
  return courseBoundaryAt({ id: '', vertices: line.map((vertex) => ({ at: { s: vertex.s }, l: vertex.l })) }, s);
}

/**
 * The cross section at the cursor's station, to look at: Boundaries with their names, lanes (edges, centres, names and widths), medians and roads,
 * the Strips covering the station in their order (later rows lie over earlier ones), each with its colour and material,
 * walls from their bottom to their top and objects near the station. A click on a Boundary selects it.
 */
export function createSectionView(canvas: HTMLCanvasElement, events: { pick(element: CourseElement | null): void }) {
  let section: SectionStructure | null = null,
    s = 0,
    selected: string | null = null;
  let boundaryX: { element: CourseElement; x: number }[] = [];

  const draw = () => {
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#0b0f14';
    c.fillRect(0, 0, canvas.width, canvas.height);
    boundaryX = [];
    if (!section) return;
    c.font = '11px system-ui, sans-serif';
    const of = (kind: CourseElement['kind']) => section!.elements.filter((e) => e.kind === kind);
    const boundaries = of('boundary').flatMap((element) => {
      const l = lateralAt(element.lines.line, s);
      return l === null ? [] : [{ element, l }];
    });
    const strips = of('strip').flatMap((element) => {
      const left = element.lines.left ? lateralAt(element.lines.left, s) : -Infinity,
        right = element.lines.right ? lateralAt(element.lines.right, s) : Infinity;
      const covers = (element.positions.start?.s ?? Infinity) <= s && s <= (element.positions.end?.s ?? -Infinity);
      return covers && left !== null && right !== null ? [{ element, left, right }] : [];
    });
    const finite = [...boundaries.map((b) => b.l), ...strips.flatMap((p) => [p.left, p.right]).filter(Number.isFinite)];
    const lo = Math.min(-10, ...finite) - 3,
      hi = Math.max(10, ...finite) + 3;
    const x = (l: number) =>
      MARGIN.left + ((Math.max(lo, Math.min(hi, l)) - lo) / (hi - lo)) * (canvas.width - MARGIN.left - MARGIN.right);
    // Walls rise from the road; heights are metres above it.
    const walls = of('wall').filter(
      (w) => (w.positions.start?.s ?? Infinity) <= s && s <= (w.positions.end?.s ?? -Infinity),
    );
    const knots = of('wall-strip-knot');
    const wallPieces = walls.flatMap((wall) => {
      const l = lateralAt(wall.lines.line, s);
      if (l === null) return [];
      return of('wall-strip')
        .filter((strip) => strip.pointer.startsWith(`${wall.pointer}/strips/`))
        .flatMap((strip) => {
          const own = knots.filter(
            (k) => k.pointer.startsWith(`${strip.pointer}/knots/`) && k.s !== null && sameCopy(k, strip),
          );
          const i = own.findIndex((k, j) => j > 0 && k.s! >= s && own[j - 1]!.s! <= s);
          if (i < 1) return [];
          const a = own[i - 1]!,
            b = own[i]!,
            t = (s - a.s!) / (b.s! - a.s! || 1);
          const at = (key: 'bottom' | 'top') =>
            Number(a.values[key]) + (Number(b.values[key]) - Number(a.values[key])) * t;
          return [{ l, bottom: at('bottom'), top: at('top'), color: strip.values.color }];
        });
    });
    const top = Math.max(2, ...wallPieces.map((p) => p.top)),
      bottom = Math.min(-0.5, ...wallPieces.map((p) => p.bottom));
    // The Strips' rows take at most half the height, thinner as they grow many, so the walls keep the rest.
    const inner = canvas.height - MARGIN.top - MARGIN.bottom;
    const row = Math.min(ROW, inner / 2 / Math.max(1, strips.length));
    const tall = inner - strips.length * row;
    const ground = MARGIN.top + (tall * top) / (top - bottom);
    const yOf = (h: number) => ground - (h / (top - bottom)) * tall;
    // Strips in their order: each a row under the road line, later rows lower; its colour and material.
    strips.forEach(({ element, left, right }, i) => {
      const y = ground + 4 + i * row;
      const color = stripColor(element.values.color);
      c.fillStyle = color ?? '#2a333d';
      c.fillRect(x(left), y, x(right) - x(left), Math.max(1, row - 2));
      // A row too thin for its material's name shows its colour alone.
      if (element.values.material && row === ROW) {
        c.fillStyle = '#e8edf2';
        c.fillText(String(element.values.material), x(Math.max(left, lo)) + 2, y + ROW - 3);
      }
    });
    // Walls.
    for (const piece of wallPieces) {
      c.fillStyle = stripColor(piece.color) ?? '#d2a8ff';
      c.fillRect(x(piece.l) - 3, yOf(piece.top), 6, Math.max(1, yOf(piece.bottom) - yOf(piece.top)));
    }
    // The road line and the lane centres.
    c.strokeStyle = '#e8edf2';
    c.beginPath();
    c.moveTo(MARGIN.left, ground);
    c.lineTo(canvas.width - MARGIN.right, ground);
    c.stroke();
    // Lanes on the road line: each lane's edges (derived, thin) and centre with its name (the centre lane's in
    // yellow), its written width below it; medians shaded; each road a green bar under its lanes.
    for (const lane of of('lane')) {
      const left = lateralAt(lane.lines.edgeLeft, s),
        right = lateralAt(lane.lines.edgeRight, s),
        centre = lateralAt(lane.lines.lane, s);
      if (left === null || right === null || centre === null) continue;
      c.fillStyle = '#56d4dd';
      c.fillRect(x(left), ground - 10, 1, 10);
      c.fillRect(x(right), ground - 10, 1, 10);
      c.fillStyle = lane.values.center === true ? '#ffd33d' : '#e3b341';
      c.fillRect(x(centre) - 1, ground - 6, 2, 6);
      if (right > left) {
        c.fillText(String(lane.values.id), x(centre) - 3, ground - 12);
        c.fillStyle = '#8e9aa6';
        c.fillText(`${(right - left).toFixed(2)}`, x(centre) - 10, ground + 22);
      }
    }
    for (const median of of('median')) {
      const left = lateralAt(median.lines.edgeLeft, s),
        right = lateralAt(median.lines.edgeRight, s);
      if (left === null || right === null || !(right > left)) continue;
      c.fillStyle = 'rgba(86, 212, 221, 0.25)';
      c.fillRect(x(left), ground - 8, x(right) - x(left), 8);
    }
    c.fillStyle = '#3fb950';
    for (const road of of('road')) {
      const left = lateralAt(road.lines.roadLeft, s),
        right = lateralAt(road.lines.roadRight, s);
      if (left !== null && right !== null && right > left) c.fillRect(x(left), ground + 2, x(right) - x(left), 3);
    }
    // Objects within a metre of the station.
    for (const object of of('object'))
      if (object.s !== null && Math.abs(object.s - s) <= 1 && object.l !== null) {
        c.fillStyle = '#ffa657';
        c.fillRect(x(object.l) - 4, ground - 14, 8, 14);
      }
    // Boundaries, named; the selected one in white.
    boundaries.forEach(({ element, l }, i) => {
      const px = x(l);
      boundaryX.push({ element, x: px });
      c.strokeStyle = c.fillStyle = element.pointer === selected ? '#ffffff' : '#8e9aa6';
      c.beginPath();
      c.moveTo(px, MARGIN.top);
      c.lineTo(px, ground);
      c.stroke();
      c.fillText(String(element.values.id), px + 2, canvas.height - MARGIN.bottom + 12 + (i % 2) * 12);
    });
    c.fillStyle = '#ff7b72';
    c.fillText(`s ${s.toFixed(1)} m · l ${lo.toFixed(0)} … ${hi.toFixed(0)} m`, MARGIN.left, 12);
  };

  canvas.addEventListener('click', (event) => {
    const box = canvas.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * canvas.width;
    const near = boundaryX.reduce<{ element: CourseElement; x: number } | null>(
      (best, b) => (Math.abs(b.x - px) < 6 && (!best || Math.abs(b.x - px) < Math.abs(best.x - px)) ? b : best),
      null,
    );
    if (near) events.pick(near.element);
  });

  return {
    setSection(next: SectionStructure | null) {
      section = next;
      draw();
    },
    setCursor(next: number) {
      s = next;
      draw();
    },
    setSelection(pointer: string | null) {
      selected = pointer;
      draw();
    },
  };
}

/** Whether a knot is the same repetition as its Strip. */
function sameCopy(knot: CourseElement, strip: CourseElement): boolean {
  return JSON.stringify(knot.copies.map((c) => c.index)) === JSON.stringify(strip.copies.map((c) => c.index));
}
