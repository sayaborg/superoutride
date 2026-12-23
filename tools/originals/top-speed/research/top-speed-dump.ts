/**
 * TOP SPEED's research dump ([Original road data](../../../../docs/original-road-data.md#an-originals-modules)): its
 * stages' sections and goal sections, each record read raw, its stages' paths and its courses' sections and skies, with
 * the ROMs read. A leaf its commands alone read.
 */
import { romRecords, type RomSet } from '../../shared/rom-set.js';
import { skyChanges } from '../top-speed-backgrounds.js';
import { courseRecords } from '../top-speed-road-across.js';
import {
  assembleTopSpeedMain,
  assembleTopSpeedSub,
  TOP_SPEED_PROGRAM_ROMS,
  TOP_SPEED_SUB_ROMS,
} from '../top-speed-rom.js';
import { courseSections, readStages, stagePaths, TOP_SPEED_ROUTES } from '../top-speed-road.js';

export function topSpeedDump(set: RomSet) {
  const main = assembleTopSpeedMain(set);
  const stages = readStages(assembleTopSpeedSub(set));
  return {
    roms: romRecords([...TOP_SPEED_PROGRAM_ROMS, ...TOP_SPEED_SUB_ROMS].flatMap(({ even, odd }) => [even, odd])),
    stages: stages.map((stage) => ({
      sections: stage.sections,
      goals: Object.fromEntries(stage.goals),
      paths: stagePaths(stage),
    })),
    courses: TOP_SPEED_ROUTES.map((route) => {
      const sections = courseSections(stages, route.forks);
      return {
        course: route.id.at(-1)!.toUpperCase(),
        sections: sections.map((s) => ({ stage: s.stage, section: s.section })),
        skies: skyChanges(main, courseRecords(sections)),
      };
    }),
  };
}
