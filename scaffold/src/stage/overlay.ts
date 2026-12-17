/**
 * The layer drawn over the app for the camera, in plain DOM and CSS:
 * a pointer that follows the real mouse, a ripple on each click, the part's
 * title card, focus rings with a short label, captions, an optional dark
 * side panel for API calls, and the end card. The camera films it with the
 * app; there is no video editor.
 *
 * Injected into every page before the app's own code. It must stay
 * self-contained (no imports, no outer variables): Playwright sends the
 * function as source text. Text is set with textContent only.
 */

/** One call in the side panel. JSON is passed already formatted and folded (see panel.ts). */
export interface PanelCall {
  readonly method: string;
  readonly path: string;
  readonly status: number | null;
  /** One plain sentence: what the call did. */
  readonly caption: string;
  /** Shown as written, for example "Authorization: Bearer ••••". Never a real credential. */
  readonly headers: readonly string[];
  readonly request: string | null;
  readonly response: string | null;
}

export interface PanelModel {
  /** Says whose system this is, so it does not read as the app's UI. */
  readonly title: string;
  readonly calls: readonly PanelCall[];
  /** Big numbers under the calls, such as a balance. */
  readonly figures: readonly { readonly label: string; readonly value: string }[];
}

export interface StageApi {
  hideTitle(fadeMs: number): Promise<void>;
  hidePointer(): void;
  showPointer(): void;
  scrollIntoView(element: Element, durationMs: number, landAt: number): Promise<void>;
  /** Rings around elements marked `data-stage-focus="<mark>"`, and an optional label. */
  showFocus(marks: readonly string[], label: string | null, fadeMs: number): Promise<void>;
  hideFocus(fadeMs: number): Promise<void>;
  showCaption(text: string, fadeMs: number): Promise<void>;
  hideCaption(fadeMs: number): Promise<void>;
  showPanel(model: PanelModel, slideMs: number): Promise<void>;
  hidePanel(slideMs: number): Promise<void>;
  endCard(title: string, subtitle: string, showMs: number, fadeMs: number): Promise<void>;
}

export const PANEL_WIDTH_PX = 600;

export function installOverlay(options: { readonly titleCard: string | null; readonly panelWidth: number }): void {
  const scope = window as unknown as { __stage?: StageApi };
  if (scope.__stage !== undefined) return;

  const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
  const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const el = (tag: string, className: string, text?: string): HTMLElement => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const font = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const mono = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const top = 2147483000;

  const css = `
    #stage-pointer { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: ${String(top + 9)};
      pointer-events: none; transform: translate(-100px, -100px); display: none; }
    .stage-ripple { position: fixed; z-index: ${String(top + 8)}; pointer-events: none; width: 44px; height: 44px;
      margin: -22px 0 0 -22px; border-radius: 50%; border: 3px solid rgba(37, 99, 235, 0.85);
      background: rgba(37, 99, 235, 0.16); animation: stage-ripple 520ms ease-out forwards; }
    @keyframes stage-ripple { from { transform: scale(0.35); opacity: 1; } to { transform: scale(1.35); opacity: 0; } }
    #stage-title { position: fixed; inset: 0; z-index: ${String(top + 7)}; display: flex; align-items: center; justify-content: center;
      background: #ffffff; transition: opacity 300ms ease; pointer-events: none; font: 600 44px/1.2 ${font}; color: #171717; }
    #stage-title .part { color: #2563eb; margin-right: 18px; }
    .stage-focus { position: fixed; z-index: ${String(top + 4)}; pointer-events: none; border-radius: 10px;
      border: 2px solid rgba(30, 41, 59, 0.7); box-shadow: 0 0 0 5px rgba(30, 41, 59, 0.08), 0 6px 24px rgba(30, 41, 59, 0.12);
      opacity: 0; transition: opacity var(--stage-fade, 300ms) ease; }
    .stage-focus.dark { border-color: rgba(241, 245, 249, 0.75); box-shadow: 0 0 0 5px rgba(241, 245, 249, 0.1); }
    .stage-label { position: fixed; z-index: ${String(top + 5)}; pointer-events: none; padding: 4px 10px; border-radius: 999px;
      background: rgba(30, 41, 59, 0.92); color: #f8fafc; white-space: nowrap; font: 500 13px/1.4 ${font};
      opacity: 0; transition: opacity var(--stage-fade, 300ms) ease; }
    .stage-focus.shown, .stage-label.shown, #stage-caption.shown { opacity: 1; }
    #stage-caption { position: fixed; left: calc((100vw - var(--stage-panel, 0px)) / 2); bottom: 56px; transform: translateX(-50%); z-index: ${String(top + 5)};
      max-width: 1200px; padding: 14px 26px; border-radius: 14px; background: rgba(15, 23, 42, 0.88); color: #f8fafc;
      font: 500 26px/1.35 ${font}; text-align: center; pointer-events: none; opacity: 0; transition: opacity var(--stage-fade, 300ms) ease; }
    #stage-panel { position: fixed; top: 0; right: 0; bottom: 0; width: ${String(options.panelWidth)}px; z-index: ${String(top + 3)};
      background: #0b1220; color: #e2e8f0; display: flex; flex-direction: column; font: 400 14px/1.5 ${font};
      transform: translateX(100%); transition: transform var(--stage-slide, 400ms) ease; box-shadow: -8px 0 32px rgba(0, 0, 0, 0.25); }
    #stage-panel.shown { transform: translateX(0); }
    #stage-panel .bar { padding: 14px 20px; background: #111a2e; border-bottom: 1px solid #1e293b; font-weight: 600; font-size: 15px; }
    #stage-panel .calls { flex: 1; overflow: hidden; padding: 12px 16px; display: flex; flex-direction: column; gap: 12px; }
    #stage-panel .call { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 10px 14px; }
    #stage-panel .line { font: 500 13px/1.5 ${mono}; color: #cbd5e1; }
    #stage-panel .line .ok { color: #4ade80; } #stage-panel .line .bad { color: #f87171; }
    #stage-panel .caption { margin-top: 4px; color: #f8fafc; font-size: 14px; }
    #stage-panel .header { font: 400 12px/1.5 ${mono}; color: #94a3b8; }
    #stage-panel pre { margin: 6px 0 0; font: 400 12.5px/1.45 ${mono}; color: #cbd5e1; white-space: pre-wrap; }
    #stage-panel .k { color: #93c5fd; } #stage-panel .s { color: #fde68a; } #stage-panel .n { color: #f9a8d4; } #stage-panel .b { color: #c4b5fd; }
    #stage-panel .figures { display: flex; gap: 16px; padding: 14px 20px; border-top: 1px solid #1e293b; }
    #stage-panel .figure .value { font: 600 34px/1.1 ${font}; color: #f8fafc; }
    #stage-panel .figure .label { font-size: 13px; color: #94a3b8; }
    #stage-end { position: fixed; inset: 0; z-index: ${String(top + 10)}; pointer-events: none; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 14px; background: #ffffff; opacity: 0; transition: opacity 600ms ease; font-family: ${font}; }
    #stage-end .title { font-size: 44px; font-weight: 600; color: #171717; }
    #stage-end .subtitle { font-size: 20px; font-weight: 500; color: #737373; }
    #stage-fade { position: fixed; inset: 0; z-index: ${String(top + 11)}; pointer-events: none; background: #000; opacity: 0; }
  `;

  const pointerSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26"><path d="M3 2 L3 21 L8.5 16 L12 24 L15.5 22.5 L12 15 L19.5 15 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  const mount = (): void => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);

    const pointer = el('div', '');
    pointer.id = 'stage-pointer';
    pointer.append(new DOMParser().parseFromString(pointerSvg, 'image/svg+xml').documentElement);
    document.body.append(pointer);
    document.addEventListener(
      'mousemove',
      (event) => {
        pointer.style.display = 'block';
        pointer.style.transform = `translate(${String(event.clientX - 3)}px, ${String(event.clientY - 2)}px)`;
      },
      { capture: true, passive: true },
    );
    document.addEventListener(
      'mousedown',
      (event) => {
        const ripple = el('div', 'stage-ripple');
        ripple.style.left = `${String(event.clientX)}px`;
        ripple.style.top = `${String(event.clientY)}px`;
        document.body.append(ripple);
        setTimeout(() => ripple.remove(), 600);
      },
      { capture: true, passive: true },
    );

    // Once per tab: a navigation inside the part does not show the card again.
    if (options.titleCard !== null && sessionStorage.getItem('stage-title-shown') !== '1') {
      sessionStorage.setItem('stage-title-shown', '1');
      const card = el('div', '');
      card.id = 'stage-title';
      const [part, ...rest] = options.titleCard.split(' · ');
      card.append(el('span', 'part', part ?? ''), el('span', '', rest.join(' · ')));
      document.body.append(card);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();

  // Focus rings: a few pixels outside the target, so they never cover it, and re-placed every frame.
  const pad = 6;
  let rings: { ring: HTMLElement; mark: string }[] = [];
  let label: HTMLElement | null = null;
  let frame = 0;

  const place = (): void => {
    let first: DOMRect | null = null;
    let last: DOMRect | null = null;
    for (const { ring, mark } of rings) {
      const target = document.querySelector(`[data-stage-focus="${mark}"]`);
      const box = target?.getBoundingClientRect();
      if (target === null || box === undefined || box.width === 0) {
        ring.style.visibility = 'hidden';
        continue;
      }
      ring.style.visibility = 'visible';
      ring.classList.toggle('dark', target.closest('#stage-panel') !== null);
      ring.style.left = `${String(box.left - pad)}px`;
      ring.style.top = `${String(box.top - pad)}px`;
      ring.style.width = `${String(box.width + pad * 2)}px`;
      ring.style.height = `${String(box.height + pad * 2)}px`;
      first ??= box;
      last = box;
    }
    if (label !== null && first !== null && last !== null) {
      // Under the last ring, right-aligned; above the first ring, like a tab, when there is no room below.
      const height = label.offsetHeight;
      const margin = 24;
      const below = last.bottom + pad + 8;
      const fitsBelow = below + height <= innerHeight - margin;
      const anchor = fitsBelow ? last : first;
      const y = fitsBelow ? below : first.top - pad - height / 2;
      const x = anchor.right + pad - label.offsetWidth;
      label.style.left = `${String(Math.max(8, Math.min(x, innerWidth - label.offsetWidth - 8)))}px`;
      label.style.top = `${String(Math.max(8, Math.min(y, innerHeight - height - margin)))}px`;
    }
    frame = requestAnimationFrame(place);
  };

  const clearFocus = (): void => {
    cancelAnimationFrame(frame);
    for (const { ring } of rings) ring.remove();
    label?.remove();
    rings = [];
    label = null;
  };

  const scrollerOf = (element: Element): Element => {
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
    }
    return document.scrollingElement ?? document.documentElement;
  };

  const animateScroll = async (scroller: Element, to: number, durationMs: number): Promise<void> => {
    const from = scroller.scrollTop;
    const target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, to));
    if (Math.abs(target - from) < 2) return;
    if (durationMs <= 0) {
      scroller.scrollTop = target;
      return;
    }
    const start = performance.now();
    await new Promise<void>((done) => {
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / durationMs);
        scroller.scrollTop = from + (target - from) * ease(t);
        if (t < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  };

  // JSON with colour: keys, strings, numbers, booleans and null.
  const colourJson = (text: string): HTMLElement => {
    const pre = el('pre', '');
    const token = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/giu;
    let at = 0;
    for (const match of text.matchAll(token)) {
      const index = match.index;
      if (index > at) pre.append(document.createTextNode(text.slice(at, index)));
      const [whole, str, colon, bool, num] = match;
      if (str !== undefined) {
        pre.append(el('span', colon === undefined ? 's' : 'k', str));
        if (colon !== undefined) pre.append(document.createTextNode(colon));
      } else if (bool !== undefined) pre.append(el('span', 'b', bool));
      else if (num !== undefined) pre.append(el('span', 'n', num));
      at = index + whole.length;
    }
    if (at < text.length) pre.append(document.createTextNode(text.slice(at)));
    return pre;
  };

  const renderPanel = (panel: HTMLElement, model: PanelModel): void => {
    panel.replaceChildren();
    panel.append(el('div', 'bar', model.title));
    const calls = el('div', 'calls');
    model.calls.forEach((call, index) => {
      const box = el('div', 'call');
      box.dataset['call'] = String(index);
      const line = el('div', 'line', `${call.method} ${call.path} `);
      if (call.status !== null) line.append(el('span', call.status < 400 ? 'ok' : 'bad', String(call.status)));
      box.append(line, el('div', 'caption', call.caption));
      // Earlier calls fold to their request line and caption; the newest shows in full.
      if (index === model.calls.length - 1) {
        for (const header of call.headers) box.append(el('div', 'header', header));
        if (call.request !== null) box.append(colourJson(call.request));
        if (call.response !== null) box.append(colourJson(call.response));
      }
      calls.append(box);
    });
    panel.append(calls);
    if (model.figures.length > 0) {
      const figures = el('div', 'figures');
      for (const figure of model.figures) {
        const item = el('div', 'figure');
        item.append(el('div', 'value', figure.value), el('div', 'label', figure.label));
        figures.append(item);
      }
      panel.append(figures);
    }
  };

  scope.__stage = {
    hidePointer() {
      const pointer = document.getElementById('stage-pointer');
      if (pointer !== null) pointer.style.visibility = 'hidden';
    },
    showPointer() {
      const pointer = document.getElementById('stage-pointer');
      if (pointer !== null) pointer.style.visibility = 'visible';
    },
    async hideTitle(fadeMs) {
      const card = document.getElementById('stage-title');
      if (card === null) return;
      card.style.opacity = '0';
      await wait(fadeMs);
      card.remove();
    },
    async scrollIntoView(element, durationMs, landAt) {
      const scroller = scrollerOf(element);
      const box = element.getBoundingClientRect();
      const view = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
      if (box.top >= view.top + 40 && box.bottom <= view.bottom - 40) return;
      await animateScroll(scroller, scroller.scrollTop + (box.top - view.top) - scroller.clientHeight * landAt, durationMs);
    },
    async showFocus(marks, text, fadeMs) {
      clearFocus();
      document.documentElement.style.setProperty('--stage-fade', `${String(fadeMs)}ms`);
      rings = marks.map((mark) => {
        const ring = el('div', 'stage-focus');
        document.body.append(ring);
        return { ring, mark };
      });
      if (text !== null) {
        label = el('div', 'stage-label', text);
        document.body.append(label);
      }
      place();
      document.body.getBoundingClientRect();
      for (const { ring } of rings) ring.classList.add('shown');
      label?.classList.add('shown');
      await wait(fadeMs);
    },
    async hideFocus(fadeMs) {
      if (rings.length === 0 && label === null) return;
      for (const { ring } of rings) ring.classList.remove('shown');
      label?.classList.remove('shown');
      await wait(fadeMs);
      clearFocus();
    },
    async showCaption(text, fadeMs) {
      document.documentElement.style.setProperty('--stage-fade', `${String(fadeMs)}ms`);
      let caption = document.getElementById('stage-caption');
      if (caption === null) {
        caption = el('div', '');
        caption.id = 'stage-caption';
        document.body.append(caption);
        caption.getBoundingClientRect();
      }
      caption.textContent = text;
      caption.classList.add('shown');
      await wait(fadeMs);
    },
    async hideCaption(fadeMs) {
      const caption = document.getElementById('stage-caption');
      if (caption === null) return;
      caption.classList.remove('shown');
      await wait(fadeMs);
      caption.remove();
    },
    async showPanel(model, slideMs) {
      let panel = document.getElementById('stage-panel');
      const isNew = panel === null;
      if (panel === null) {
        panel = el('aside', '');
        panel.id = 'stage-panel';
        document.body.append(panel);
      }
      renderPanel(panel, model);
      if (!isNew) return;
      document.documentElement.style.setProperty('--stage-slide', `${String(slideMs)}ms`);
      // The app keeps the rest of the width. Fixed-position app elements may need their own rule.
      document.documentElement.style.width = `calc(100% - ${String(options.panelWidth)}px)`;
      document.documentElement.style.setProperty('--stage-panel', `${String(options.panelWidth)}px`);
      panel.getBoundingClientRect();
      panel.classList.add('shown');
      await wait(slideMs);
    },
    async hidePanel(slideMs) {
      const panel = document.getElementById('stage-panel');
      if (panel === null) return;
      panel.classList.remove('shown');
      await wait(slideMs);
      panel.remove();
      document.documentElement.style.width = '';
      document.documentElement.style.removeProperty('--stage-panel');
    },
    async endCard(title, subtitle, showMs, fadeMs) {
      clearFocus();
      document.getElementById('stage-caption')?.remove();
      const pointer = document.getElementById('stage-pointer');
      if (pointer !== null) pointer.style.visibility = 'hidden';
      const card = el('div', '');
      card.id = 'stage-end';
      card.append(el('div', 'title', title), el('div', 'subtitle', subtitle));
      const fade = el('div', '');
      fade.id = 'stage-fade';
      fade.style.transition = `opacity ${String(fadeMs)}ms ease`;
      document.body.append(card, fade);
      card.getBoundingClientRect();
      card.style.opacity = '1';
      await wait(600 + showMs);
      if (fadeMs === 0) return;
      fade.style.opacity = '1';
      await wait(fadeMs);
    },
  };
}

/**
 * The overlay as page source. tsx names functions through a `__name` helper
 * that only exists in Node, so the page gets a stand-in.
 */
export function overlayScript(options: Parameters<typeof installOverlay>[0]): string {
  return `(() => { const __name = (target) => target; window.__name = __name; (${installOverlay.toString()})(${JSON.stringify(options)}); })();`;
}
