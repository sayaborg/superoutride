import { contentDigest } from '../../src/core/content-digest.js';

/** The files asked for at once: enough that a site of thousands is read in seconds, few enough for any host. */
const AT_ONCE = 16;

/**
 * Check that a site at `root` serves every file its staging listed in `list`, each the bytes staged
 * ([build outputs](../../docs/development.md#build-outputs)): `sha256sum`'s lines, a SHA-256 and the file's path from
 * the root. `query` keeps a cache from answering for an earlier site. The number of files; one that is absent or
 * another's bytes fails, all of them named.
 */
export async function verifyPublishedFiles(
  root: URL,
  list: string,
  query: string,
  request: (url: URL) => Promise<Response>,
): Promise<number> {
  const files = list.split('\n').filter(Boolean);
  if (!files.length) throw new Error('The site lists no files');
  const wrong: string[] = [];
  const next = files.values();
  const check = async () => {
    for (const line of next) {
      const [, sha256, path] = /^([0-9a-f]{64}) [ *]\.\/(.+)$/.exec(line) ?? [];
      if (!path) throw new Error(`Not a listed file: ${line}`);
      const url = new URL(path, root);
      url.search = query;
      const response = await request(url);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (response.status !== 200) wrong.push(`${path} (${response.status})`);
      else if ((await contentDigest(bytes)) !== sha256) wrong.push(`${path} (other bytes)`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, check));
  if (wrong.length) throw new Error(`The site does not serve what was staged: ${wrong.sort().join(', ')}`);
  return files.length;
}
