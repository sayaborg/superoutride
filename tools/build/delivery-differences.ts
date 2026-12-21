import type { ContentEntry } from '../../src/content/content-manifest.js';
import { contentDigest } from '../../src/core/content-digest.js';
import type { DeliveredFile } from '../authoring/compile-content.js';

/**
 * Where the files a compile delivers and a delivery's manifest differ, both ways, each named once: a file the compile
 * delivers that the manifest lacks, an entry nothing compiled, a kind and ID either names twice, and a file whose
 * digest is not its entry's. None means the delivery is exactly the compile's.
 */
export async function deliveryDifferences(
  files: readonly DeliveredFile[],
  entries: readonly ContentEntry[],
): Promise<string[]> {
  const differences: string[] = [];
  const named = <T extends { readonly kind: string; readonly id: string }>(items: readonly T[], side: string) => {
    const byName = new Map<string, T>();
    for (const item of items) {
      const name = `${item.kind} ${item.id}`;
      if (byName.has(name)) differences.push(`${name} is named twice by the ${side}`);
      else byName.set(name, item);
    }
    return byName;
  };
  const compiled = named(files, 'compile'),
    delivered = named(entries, 'manifest');
  for (const [name, file] of compiled) {
    const entry = delivered.get(name);
    if (!entry) differences.push(`${name} is compiled but not delivered`);
    else if ((await contentDigest(file.bytes)) !== entry.sha256) differences.push(`${name} differs from its delivery`);
  }
  for (const name of delivered.keys())
    if (!compiled.has(name)) differences.push(`${name} is delivered but not compiled`);
  return differences;
}
