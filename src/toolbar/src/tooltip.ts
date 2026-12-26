// The toolbar is rendered offscreen, so the browser's native `title` hover
// label has no window to appear in. Draw it in the page instead, for every
// element that has a `title`.
const DELAY_MS = 200;
const GAP = 8;

export function installTooltips(doc: Document = document): void {
  const tip = doc.createElement('div');
  tip.setAttribute('role', 'tooltip');
  tip.style.cssText =
    'position:fixed;z-index:2147483647;pointer-events:none;display:none;max-width:260px;' +
    'padding:4px 8px;border-radius:6px;font-size:12px;line-height:1.3;box-shadow:0 10px 30px #0006';
  doc.body.append(tip);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let owner: Element | null = null;

  const hide = () => {
    clearTimeout(timer);
    owner = null;
    tip.style.display = 'none';
  };

  const applyTheme = (el: Element) => {
    // Design Mode scopes --ui-* tokens to .design-review, not body.
    const scope = el.closest('.design-review');
    if (scope && typeof getComputedStyle === 'function') {
      const cs = getComputedStyle(scope);
      tip.style.background = cs.getPropertyValue('--ui-surface').trim() || 'var(--palette-bg)';
      tip.style.color = cs.getPropertyValue('--ui-text').trim() || 'var(--text-primary)';
      tip.style.border = `1px solid ${cs.getPropertyValue('--ui-line-strong').trim() || 'var(--palette-border)'}`;
      return;
    }
    tip.style.background = 'var(--palette-bg)';
    tip.style.color = 'var(--text-primary)';
    tip.style.border = '1px solid var(--palette-border)';
  };

  const show = (el: Element) => {
    const text = el.getAttribute('title');
    if (!text) return;
    applyTheme(el);
    tip.textContent = text;
    tip.style.display = 'block';
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = Math.max(GAP, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - GAP));
    const below = r.bottom + GAP;
    const top = below + h > innerHeight - GAP ? Math.max(GAP, r.top - h - GAP) : below;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };

  doc.addEventListener('mouseover', (e) => {
    const el = e.target instanceof Element ? e.target.closest('[title]') : null;
    if (el === owner) return;
    hide();
    if (!el) return;
    owner = el;
    timer = setTimeout(() => show(el), DELAY_MS);
  });
  doc.addEventListener('focusin', (e) => {
    const el = e.target instanceof Element ? e.target.closest('[title]') : null;
    hide();
    // Skip mouse-triggered focusin so clicks do not flash tooltips.
    if (!el || !el.matches(':focus-visible')) return;
    owner = el;
    show(el);
  });
  doc.addEventListener('focusout', hide);
  for (const type of ['mousedown', 'keydown', 'wheel', 'blur']) {
    doc.addEventListener(type, hide, true);
  }
  doc.addEventListener('mouseleave', hide);
}
