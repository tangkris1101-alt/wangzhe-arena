interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
  color: string;
  alpha: number;
}

const PALETTE = ['#ffd98a', '#ffe9b8', '#7fe7ff', '#e8c477', '#ffb36b', '#9fd8ff'];

/**
 * Lightweight ambient particle field (golden motes / cyan wisps) rendered on a
 * transparent canvas. Pauses automatically when `stop()` is called and respects
 * `prefers-reduced-motion`.
 */
export class ParticleField {
  private readonly ctx: CanvasRenderingContext2D | null;
  private motes: Mote[] = [];
  private raf = 0;
  private running = false;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private last = 0;
  private density = 1;
  private ro: ResizeObserver | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    this.seed();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        this.resize();
        if (this.running) this.draw(0);
      });
      this.ro.observe(canvas);
    }
    window.addEventListener('resize', this.onResize);
  }

  private readonly onResize = (): void => {
    this.resize();
  };

  private reducedMotion(): boolean {
    try {
      return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  private seed(): void {
    const count = Math.round(42 * this.density);
    this.motes = [];
    for (let i = 0; i < count; i++) {
      const cyan = i % 4 === 0;
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.8 + Math.random() * (cyan ? 1.6 : 2.4),
        vx: (Math.random() - 0.5) * 0.012,
        vy: -(0.008 + Math.random() * 0.026),
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 1.1,
        color: cyan ? '#7fe7ff' : PALETTE[Math.floor(Math.random() * PALETTE.length)],
        alpha: 0.25 + Math.random() * 0.55,
      });
    }
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  setDensity(density: number): void {
    const next = Math.max(0.2, Math.min(1.5, density));
    if (Math.abs(next - this.density) < 0.01) return;
    this.density = next;
    this.seed();
  }

  start(): void {
    if (this.running) return;
    this.resize();
    if (this.reducedMotion()) {
      this.draw(0);
      return;
    }
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.draw(dt);
    this.raf = requestAnimationFrame(this.tick);
  };

  private draw(dt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.w;
    const h = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      m.x += (m.vx + Math.sin(m.phase) * 0.006) * dt;
      m.y += m.vy * dt;
      m.phase += m.speed * dt;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = Math.random();
      }
      if (m.x < -0.05) m.x = 1.05;
      if (m.x > 1.05) m.x = -0.05;
      const x = m.x * w;
      const y = m.y * h;
      const twinkle = 0.55 + 0.45 * Math.sin(m.phase * 2.1);
      const a = m.alpha * twinkle;
      const radius = m.r * 4.2;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, m.color);
      grad.addColorStop(0.28, m.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a * 0.55;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, a + 0.1);
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(x, y, m.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  destroy(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    this.ro?.disconnect();
    this.ro = null;
  }
}
