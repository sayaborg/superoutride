// The one way a page at the site's root finds the build it opens, for the game and every tool.
const COMMIT = /^[0-9a-f]{40}$/;

/**
 * The address of `path` within the build this page opens. A published site has `version.txt`, its build's commit, and
 * serves that build alone, under `build/<commit>/`; local development has none (404) and opens `dist/`. When the build
 * cannot be reached (no answer or its text cut off, another failure or no commit in `version.txt`, or the build not
 * served), the page shows why, with a retry; the answer is then null. A published page never opens `dist/`.
 */
export async function buildUrl(path) {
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
  const url = new URL(`./build/${version}/${path}`, location.href);
  const served = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then(
    (answer) => answer.ok,
    () => false,
  );
  return served ? url : cannotOpen('The published build could not be reached.');
}

/** Say why the page cannot open, offering a retry; answer null. */
function cannotOpen(reason) {
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = reason;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => location.reload());
  message.append(' ', retry);
  document.body.prepend(message);
  return null;
}
