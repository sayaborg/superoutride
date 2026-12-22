import { admit, requireAdmission, type AdmissionResult } from '../core/admission.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';

/**
 * Admit a compiled course against the vehicle catalog: each crossing car's vehicle is a catalog vehicle and its
 * palette one of that vehicle's sprite set's colors. A course compiles without the catalog (`compileCourseDocument`);
 * the build admits every course here before delivery, and a run admits its course here before it reads its crossing
 * cars.
 */
export function admitCourseVehicles(
  course: CompiledCourse,
  vehicles: readonly CompiledVehicleDefinition[],
  document: string,
): AdmissionResult<CompiledCourse> {
  return admit(document, () => {
    course.sections.forEach((section, i) => {
      for (const [j, crossing] of section.crossings.entries()) {
        const palette = section.appearance.crossingPalettes[j]!;
        const at = `/sections/${i}/crossings`;
        const where = `The crossing car at ${crossing.s.toFixed(2)} m in ${section.id}`;
        const vehicle = vehicles.find((v) => v.compiledVehicle.id === crossing.vehicle);
        requireAdmission(
          vehicle !== undefined,
          'unresolved_reference',
          at,
          `${where} drives no catalog vehicle ${crossing.vehicle}`,
        );
        requireAdmission(
          spriteSetHasColor(vehicle.spriteSet, palette),
          'unresolved_reference',
          at,
          `${where}: ${crossing.vehicle} has no color ${palette}`,
        );
      }
    });
    return course;
  });
}
