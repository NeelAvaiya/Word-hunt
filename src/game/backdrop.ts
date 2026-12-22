// Deep-space background: a pre-painted nebula and planet, plus moving parallax stars
// that stretch into streaks during a warp (a new wave).
import { createStars, updateStars, type Star } from './entities';

type Ctx = CanvasRenderingContext2D;

const STAR_COLORS = ['#ffffff', '#bfe9ff', '#ffe2b0'];

function blob(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export class Backdrop {
  private stars: Star[] = createStars(150);
  private painted: HTMLCanvasElement | null = null;
  private w = 0;
  private h = 0;
  /** 0 = cruising, 1 = full warp. */
  private warpT = 0;

  warp(): void {
    this.warpT = 1;
  }

  update(dt: number, speed: number): void {
    this.warpT = Math.max(0, this.warpT - dt * 0.75);
    updateStars(this.stars, dt, speed + this.warpT * this.warpT * 1.6);
  }

  draw(ctx: Ctx, w: number, h: number): void {
    if (!this.painted || w !== this.w || h !== this.h) this.paint(w, h);
    ctx.globalAlpha = 1;
    if (this.painted) ctx.drawImage(this.painted, 0, 0, w, h);
    const stretch = this.warpT * this.warpT * 90;
    this.stars.forEach((s, i) => {
      ctx.globalAlpha = 0.2 + s.z * 0.7;
      ctx.fillStyle = STAR_COLORS[i % 3];
      const size = 0.5 + s.z * s.z * 1.9;
      ctx.fillRect(s.x * w, s.y * h - stretch * s.z, size, size + stretch * s.z);
    });
    ctx.globalAlpha = 1;
  }

  private paint(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const c = document.createElement('canvas');
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(c.width / w, c.height / h);
    const m = Math.max(w, h);
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#03060e');
    base.addColorStop(0.6, '#061320');
    base.addColorStop(1, '#0b2430');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';
    // A band of gas running diagonally across the sky.
    for (let i = 0; i < 46; i++) {
      const k = i / 45;
      const x = w * (-0.1 + k * 1.2) + (Math.random() - 0.5) * m * 0.22;
      const y = h * (0.62 - k * 0.5) + (Math.random() - 0.5) * m * 0.26;
      const color = i % 5 === 0 ? '#c4502a' : i % 3 === 0 ? '#1d5f8a' : '#0f6b6a';
      blob(ctx, x, y, m * (0.07 + Math.random() * 0.17), color, 0.1);
    }
    ctx.globalCompositeOperation = 'source-over';
    // Dark dust lanes give the gas some shape.
    for (let i = 0; i < 16; i++) {
      const k = i / 15;
      blob(ctx, w * k + (Math.random() - 0.5) * 80, h * (0.58 - k * 0.42), m * (0.04 + Math.random() * 0.07), '#02050b', 0.22);
    }
    this.paintPlanet(ctx, w * 0.86, h * 0.2, Math.min(w, h) * 0.15);
    ctx.globalAlpha = 1;
    this.painted = c;
  }

  private paintPlanet(ctx: Ctx, x: number, y: number, r: number): void {
    ctx.save();
    ctx.globalAlpha = 1;
    blob(ctx, x, y, r * 1.5, '#d9713a', 0.22);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#8c4a32';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    const bands = ['#a85f3c', '#7a3d2c', '#c07a4a', '#6d3527', '#9c553a', '#b86d42'];
    let by = -r;
    for (let i = 0; by < r; i++) {
      const bh = r * (0.12 + ((i * 7) % 5) * 0.05);
      ctx.fillStyle = bands[i % bands.length];
      ctx.globalAlpha = 0.75;
      ctx.fillRect(-r * 1.2, by, r * 2.4, bh);
      by += bh;
    }
    ctx.globalAlpha = 1;
    // Night side
    const shade = ctx.createRadialGradient(-r * 0.6, -r * 0.35, r * 0.2, -r * 0.3, -r * 0.1, r * 1.45);
    shade.addColorStop(0, 'rgba(2,5,11,0)');
    shade.addColorStop(0.55, 'rgba(2,5,11,0.55)');
    shade.addColorStop(1, 'rgba(2,5,11,0.98)');
    ctx.fillStyle = shade;
    ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
    ctx.restore();
  }
}
