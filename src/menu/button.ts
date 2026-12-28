/**
 * A "back to menu" button for the games. It appears when the mouse moves and then hides, so
 * it stays out of a child's way. Escape also returns to the menu.
 */
const link = document.createElement('a');
link.href = `/${location.search.includes('demo') ? '?demo' : ''}`;
link.textContent = '\u2190 Menu';
link.style.cssText =
  'position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:10;padding:14px 20px;' +
  'border-radius:40px;background:rgba(10,8,30,.82);color:#fff;border:2px solid #fff;' +
  'font:700 18px "Avenir Next",system-ui,sans-serif;text-decoration:none;transition:opacity .4s;cursor:pointer';
document.body.append(link);

let timer: ReturnType<typeof setTimeout>;
function show(): void {
  link.style.opacity = '1';
  link.style.pointerEvents = 'auto';
  document.body.style.cursor = '';
  clearTimeout(timer);
  timer = setTimeout(() => {
    link.style.opacity = '0';
    link.style.pointerEvents = 'none';
    document.body.style.cursor = 'none';
  }, 4000);
}
addEventListener('pointermove', show);
addEventListener('keydown', (e) => {
  // In fullscreen the browser uses Escape to leave fullscreen first.
  if (e.key === 'Escape' && !document.fullscreenElement) link.click();
});
show();
