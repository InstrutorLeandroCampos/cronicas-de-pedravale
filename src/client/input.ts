import { BTN } from '../sim/sim';

/** Junta teclado, mouse e toque num único comando por passo. */
export class Controls {
  keys = new Set<string>(); mouse = { x: 0, y: 0, moved: -1e9 }; touch = false; blocked = false;
  onUi: (k: 'menu' | 'chat') => void = () => {};
  private once = 0; private held = 0; private stick = { x: 0, y: 0 };

  constructor(cv: HTMLCanvasElement) {
    const map: Record<string, number> = { KeyJ: BTN.attack, KeyK: BTN.skill, Space: BTN.dash, KeyQ: BTN.potion, KeyE: BTN.use | BTN.hold };
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.code === 'Escape' && !e.repeat) return this.onUi('menu');
      if (this.blocked) return;
      if (e.code === 'Enter') { e.preventDefault(); return this.onUi('chat'); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (map[e.code] || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.once |= map[e.code] ?? 0;
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY, moved: performance.now() }; });
    cv.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') return this.useTouch();
      (document.activeElement as HTMLElement | null)?.blur?.();
      this.mouse = { x: e.clientX, y: e.clientY, moved: performance.now() };
      const b = e.button === 2 ? BTN.skill : BTN.attack; this.held |= b; if (!this.blocked) this.once |= b;
    });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.held = 0; });
    const st = document.getElementById('stick')!, knob = st.firstElementChild as HTMLElement;
    const move = (e: PointerEvent) => {
      const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 46, y = (e.clientY - r.top - r.height / 2) / 46; const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; } this.stick = l < 0.2 ? { x: 0, y: 0 } : { x, y }; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`;
    };
    st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); move(e); });
    st.addEventListener('pointermove', e => { if (st.hasPointerCapture(e.pointerId)) move(e); });
    for (const k of ['pointerup', 'pointercancel']) st.addEventListener(k, () => { this.stick = { x: 0, y: 0 }; knob.style.transform = ''; });
    document.querySelectorAll<HTMLElement>('#touch button').forEach(b => {
      const v = Number(b.dataset.b); let down = false;
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down = true; this.once |= v; this.held |= v; });
      for (const k of ['pointerup', 'pointercancel']) b.addEventListener(k, () => { if (down) { down = false; this.held &= ~v; } });
    });
    if (matchMedia('(pointer: coarse)').matches) this.useTouch();
  }
  useTouch() { if (this.touch) return; this.touch = true; document.getElementById('touch')!.hidden = false; document.body.classList.add('touching'); }
  clear() { this.keys.clear(); this.held = 0; this.once = 0; this.stick = { x: 0, y: 0 }; }
  read() {
    if (this.blocked) { this.once = 0; return { x: 0, y: 0, b: 0 }; }
    const k = (...c: string[]) => (c.some(v => this.keys.has(v)) ? 1 : 0);
    const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.x, y = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') + this.stick.y;
    let b = this.once | (this.held & (BTN.attack | BTN.skill | BTN.hold));
    if (k('KeyJ')) b |= BTN.attack; if (k('KeyE')) b |= BTN.hold;
    this.once = 0;
    return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), b };
  }
}
