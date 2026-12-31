/** Shows an error in the box of a map, in place of a black picture. The style is here: the style sheet can be what is missing. */
export function showError(box: HTMLElement, error: Error): void {
  console.error(error);
  const text = document.createElement('p');
  text.className = 'rnk-map-error';
  text.textContent = error.message;
  text.style.cssText =
    'position:absolute;inset:auto 0 0;margin:0;padding:12px 16px;z-index:1;overflow-wrap:anywhere;' +
    'font:13px/1.4 "Segoe UI",sans-serif;color:#fff;background:#8c1d18';
  box.append(text);
}
