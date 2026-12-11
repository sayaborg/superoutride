import { setCourseBoards } from '../view/course-sprite.js';

/**
 * Stage BW trial, DEV only: a DEV button and the B key switch course pictures between standing as boards in the road's
 * section (the default) and the former drawing, at once, so the same scene compares both. Removed when the trial is
 * decided.
 */
export function mountBoardControls() {
  const parent = document.querySelector('#dev-panel nav');
  if (!parent) throw new Error('DEV settings container is missing');
  let on = true;
  const button = document.createElement('button');
  button.type = 'button';
  const show = () => {
    setCourseBoards(on);
    button.textContent = on ? 'COURSE PICTURES: BOARDS (B)' : 'COURSE PICTURES: FORMER (B)';
    button.className = on ? 'selector-button active' : 'selector-button';
    button.setAttribute('aria-pressed', String(on));
  };
  const toggle = () => {
    on = !on;
    show();
  };
  button.addEventListener('click', toggle);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyB' && !event.repeat) toggle();
  });
  const group = document.createElement('section');
  group.className = 'selector-group';
  group.setAttribute('aria-label', 'Course picture drawing');
  group.append(button);
  parent.prepend(group);
  show();
}
