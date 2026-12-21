import type { AdmissionResult } from '../core/admission.js';
import { requireLoaded } from './content-load-error.js';
import type { ContentDelivery } from './content-delivery.js';

/** Generated products are admitted with their delivered path as the diagnostic document. */
export async function admitProduct<T>(
  content: ContentDelivery,
  kind: 'course-index' | 'vehicle-sprite-index' | 'reference-times' | 'racing-line' | 'engine-loudness',
  id: string,
  read: (value: unknown, document: string) => AdmissionResult<T> | Promise<AdmissionResult<T>>,
): Promise<T> {
  const value = await content.json(kind, id);
  const document = content.manifest.files.find((file) => file.kind === kind && file.id === id)!.path;
  return requireLoaded(await read(value, document));
}
