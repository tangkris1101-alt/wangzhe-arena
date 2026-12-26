import type { TooltipApi, TooltipContent } from './types';
import { esc } from './helpers';

const TIP_HTML = `<div class="ui-tooltip__head">
    <div class="ui-tooltip__icon" data-tip-icon></div>
    <div class="ui-tooltip__heading">
      <div class="ui-tooltip__kicker" data-tip-kicker></div>
      <div class="ui-tooltip__title" data-tip-title></div>
      <div class="ui-tooltip__subtitle" data-tip-subtitle></div>
    </div>
  </div>
  <div class="ui-tooltip__body" data-tip-body></div>
  <div class="ui-tooltip__meta" data-tip-meta></div>
  <div class="ui-tooltip__tip" data-tip-tip></div>
  <div class="ui-tooltip__footer" data-tip-footer></div>
  <span class="ui-tooltip__arrow" aria-hidden="true"></span>`;

/**
 * Global hover / focus tooltip. Any element carrying `data-tip="<key>"` shows
 * the content resolved by the controller for that key. Positioning is fixed
 * and clamped to the viewport.
 */
export class TooltipManager implements TooltipApi {
  readonly el: HTMLDivElement;
  private currentTarget: HTMLElement | null = null;
  private currentKey: string | null = null;
  private visible = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly resolve: (key: string) => TooltipContent | null,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'ui-tooltip';
    this.el.setAttribute('role', 'tooltip');
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = TIP_HTML;
    host.appendChild(this.el);
    this.onOver = this.onOver.bind(this);
    this.onOut = this.onOut.bind(this);
    this.onFocusIn = this.onFocusIn.bind(this);
    this.onFocusOut = this.onFocusOut.bind(this);
    this.onHide = this.onHide.bind(this);
    host.addEventListener('mouseover', this.onOver);
    host.addEventListener('mouseout', this.onOut);
    host.addEventListener('focusin', this.onFocusIn);
    host.addEventListener('focusout', this.onFocusOut);
    window.addEventListener('resize', this.onHide);
    window.addEventListener('blur', this.onHide);
    host.addEventListener('scroll', this.onHide, true);
  }

  private tipTarget(node: EventTarget | null): HTMLElement | null {
    if (!(node instanceof Element)) return null;
    const el = node.closest<HTMLElement>('[data-tip]');
    return el && this.host.contains(el) ? el : null;
  }

  private onOver(ev: MouseEvent): void {
    const target = this.tipTarget(ev.target);
    if (!target) return;
    const key = target.dataset.tip ?? '';
    if (this.visible && target === this.currentTarget && key === this.currentKey) return;
    this.show(target, key);
  }

  private onOut(ev: MouseEvent): void {
    if (!this.visible || !this.currentTarget) return;
    const target = this.tipTarget(ev.target);
    if (target !== this.currentTarget) return;
    const to = ev.relatedTarget;
    if (to instanceof Node && this.currentTarget.contains(to)) return;
    this.hide();
  }

  private onFocusIn(ev: FocusEvent): void {
    const target = this.tipTarget(ev.target);
    if (!target) return;
    // Only keyboard / programmatic focus opens the tooltip (buttons clicked with
    // the mouse receive focus too, but the click handler hides it afterwards).
    this.show(target, target.dataset.tip ?? '');
  }

  private onFocusOut(ev: FocusEvent): void {
    if (!this.currentTarget) return;
    if (ev.target === this.currentTarget) this.hide();
  }

  private onHide(): void {
    this.hide();
  }

  show(target: HTMLElement, key: string): void {
    const content = key ? this.resolve(key) : null;
    if (!content) {
      this.hide();
      return;
    }
    this.currentTarget = target;
    this.currentKey = key;
    this.render(content);
    this.el.classList.add('is-visible');
    this.el.setAttribute('aria-hidden', 'false');
    this.visible = true;
    this.position(target);
  }

  hide(): void {
    if (!this.visible) {
      this.currentTarget = null;
      this.currentKey = null;
      return;
    }
    this.visible = false;
    this.currentTarget = null;
    this.currentKey = null;
    this.el.classList.remove('is-visible');
    this.el.setAttribute('aria-hidden', 'true');
  }

  refresh(): void {
    if (!this.visible || !this.currentTarget || !this.currentKey) return;
    if (!this.currentTarget.isConnected) {
      this.hide();
      return;
    }
    const content = this.resolve(this.currentKey);
    if (!content) {
      this.hide();
      return;
    }
    this.render(content);
    this.position(this.currentTarget);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  private render(c: TooltipContent): void {
    const q = <T extends HTMLElement>(sel: string) => this.el.querySelector(sel) as T;
    this.el.style.setProperty('--tip-accent', c.accent ?? '#e8c477');
    const icon = q('[data-tip-icon]');
    icon.innerHTML = c.iconHtml ?? '';
    icon.style.display = c.iconHtml ? '' : 'none';
    const set = (sel: string, html: string) => {
      const node = q(sel);
      node.innerHTML = html;
      node.style.display = html ? '' : 'none';
    };
    set('[data-tip-kicker]', c.kicker ? esc(c.kicker) : '');
    set('[data-tip-title]', esc(c.title));
    set('[data-tip-subtitle]', c.subtitle ? esc(c.subtitle) : '');
    set('[data-tip-body]', c.body ?? '');
    set('[data-tip-tip]', c.tip ? `<span class="ui-tooltip__tiplabel">要诀</span>${esc(c.tip)}` : '');
    set('[data-tip-footer]', c.footer ? esc(c.footer) : '');
    set(
      '[data-tip-meta]',
      c.meta && c.meta.length
        ? c.meta.map((m) => `<span class="ui-tooltip__metaitem"><em>${esc(m.label)}</em><b>${esc(m.value)}</b></span>`).join('')
        : '',
    );
  }

  private position(target: HTMLElement): void {
    const rect = target.getBoundingClientRect();
    const tip = this.el;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const gap = 12;

    let placeBelow = rect.top - th - gap < pad;
    let top = placeBelow ? rect.bottom + gap : rect.top - th - gap;
    if (top + th > vh - pad) top = Math.max(pad, vh - pad - th);

    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.min(Math.max(pad, left), Math.max(pad, vw - pad - tw));

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.dataset.place = placeBelow ? 'below' : 'above';

    const arrow = tip.querySelector<HTMLElement>('.ui-tooltip__arrow');
    if (arrow) {
      const ax = Math.min(Math.max(16, rect.left + rect.width / 2 - left), tw - 16);
      arrow.style.left = `${Math.round(ax)}px`;
    }
  }

  destroy(): void {
    this.host.removeEventListener('mouseover', this.onOver);
    this.host.removeEventListener('mouseout', this.onOut);
    this.host.removeEventListener('focusin', this.onFocusIn);
    this.host.removeEventListener('focusout', this.onFocusOut);
    window.removeEventListener('resize', this.onHide);
    window.removeEventListener('blur', this.onHide);
    this.host.removeEventListener('scroll', this.onHide, true);
    this.el.remove();
  }
}
