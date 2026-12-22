/**
 * The one way a page at the site's root opens its build. The page names the build itself: `dist/` in the source, and
 * the build's own directory once published, written as the site is staged. Where `open` fails (the site is out of reach,
 * or a page kept from before names a build no longer served), the page shows it, with a retry that asks for the page
 * anew.
 */
export async function openBuild(open) {
  try {
    await open();
  } catch (error) {
    console.error(error);
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'The game could not be opened.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => location.reload());
    message.append(' ', retry);
    document.body.prepend(message);
  }
}
