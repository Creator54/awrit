import { expect, test } from 'bun:test';
import { installTooltips } from './src/tooltip';

class FakeElement {
  attributes: Record<string, string> = {};
  style: Record<string, string> = {};
  textContent = '';
  offsetWidth = 80;
  offsetHeight = 24;
  focusVisible = false;
  scope: FakeElement | null = null;
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  closest(selector: string) {
    if (selector === '[title]') return 'title' in this.attributes ? this : null;
    if (selector === '.design-review') return this.scope;
    return null;
  }
  matches(selector: string) {
    return selector === ':focus-visible' ? this.focusVisible : false;
  }
  getBoundingClientRect() {
    return { left: 100, top: 40, right: 130, bottom: 68, width: 30, height: 28 };
  }
}

test('tooltip shows on keyboard focus-visible, skips mouse focusin, hides on focusout, and reads design-review vars', () => {
  const listeners = new Map<string, Array<(e: any) => void>>();
  let tip: FakeElement | undefined;
  const doc: any = {
    body: { append: (el: FakeElement) => { tip = el; } },
    createElement: () => new FakeElement(),
    addEventListener: (type: string, fn: (e: any) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
  };
  const emit = (type: string, target: FakeElement) => {
    for (const fn of listeners.get(type) ?? []) fn({ target });
  };
  const prevElement = (globalThis as any).Element;
  const prevGcs = (globalThis as any).getComputedStyle;
  const prevInnerWidth = (globalThis as any).innerWidth;
  const prevInnerHeight = (globalThis as any).innerHeight;
  (globalThis as any).Element = FakeElement;
  (globalThis as any).innerWidth = 800;
  (globalThis as any).innerHeight = 600;
  (globalThis as any).getComputedStyle = () => ({
    getPropertyValue: (name: string) =>
      ({ '--ui-surface': '#17181c', '--ui-text': '#eef0eb', '--ui-line-strong': '#55565f' })[name] ?? '',
  });
  try {
    installTooltips(doc);
    const btn = new FakeElement();
    btn.setAttribute('title', 'Send 1 note to chat');
    btn.scope = new FakeElement();

    btn.focusVisible = false;
    emit('focusin', btn);
    expect(tip?.style.display).toBe('none');

    btn.focusVisible = true;
    emit('focusin', btn);
    expect(tip?.style.display).toBe('block');
    expect(tip?.textContent).toBe('Send 1 note to chat');
    expect(tip?.style.background).toBe('#17181c');
    expect(tip?.style.color).toBe('#eef0eb');
    expect(tip?.style.border).toBe('1px solid #55565f');

    emit('focusout', btn);
    expect(tip?.style.display).toBe('none');
  } finally {
    (globalThis as any).Element = prevElement;
    (globalThis as any).getComputedStyle = prevGcs;
    (globalThis as any).innerWidth = prevInnerWidth;
    (globalThis as any).innerHeight = prevInnerHeight;
  }
});
