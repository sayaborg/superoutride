// The one way a page at the site's root finds the build it opens, for the game and every tool.
const COMMIT = /^[0-9a-f]{40}$/;

/**
 * The address of `path` within the build this page opens. A published site has `version.txt`, its build's commit, and
 * serves that build alone, under `build/<commit>/`; local development has none (404) and opens `dist/`. `asked`, a
 * commit, opens that build instead of the published one (the workbench's run). When the build cannot be reached (no
 * answer or its text cut off, another failure or no commit in `version.txt`, or the build not served: a build no
 * longer published), the page shows why, with a retry and, for an asked build, the published one; the answer is then
 * null. A published page never opens `dist/`.
 */
export async function buildUrl(path, asked = null) {
  // Reading the version is one step: its answer and its text fail alike.
  let response, version;
  try {
    response = await fetch(`./version.txt?t=${Date.now()}`, { cache: 'no-store' });
    if (response.status === 404) return new URL(`./dist/${path}`, location.href);
    version = response.ok ? (await response.text()).trim() : '';
  } catch {
    return cannotOpen('The site could not be reached.');
  }
  if (!COMMIT.test(version))
    return cannotOpen(`The site's version could not be read${response.ok ? '' : ` (${response.status})`}.`);
  const build = asked !== null && COMMIT.test(asked) ? asked : version;
  const url = new URL(`./build/${build}/${path}`, location.href);
  const served = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then(
    (answer) => answer.ok,
    () => false,
  );
  if (served) return url;
  return build === version
    ? cannotOpen('The published build could not be reached.')
    : cannotOpen(`The build ${build.slice(0, 7)} is no longer published.`, true);
}

/** Say why the page cannot open, offering a retry and, when `published`, the published build; answer null. */
function cannotOpen(reason, published = false) {
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = reason;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => location.reload());
  message.append(' ', retry);
  if (published) {
    const current = new URL(location.href);
    current.searchParams.delete('workbench');
    const link = document.createElement('a');
    link.href = current.href;
    link.textContent = 'Open the published build';
    message.append(' ', link);
  }
  document.body.prepend(message);
  return null;
}
