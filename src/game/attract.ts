// Live scene behind the menus: the same space, ships and aliens as in the game.
import { Backdrop } from './backdrop';
import { ALIEN_VARIANTS, type Alien } from './entities';
import { drawAlien, drawShip } from './render';

export function startAttract(canvas: HTMLCanvasElement, isVisible: () => boolean, still: boolean): void {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const backdrop = new Backdrop();
  const aliens = Array.from({ length: 5 }, (_, i) => ({
    variant: i % ALIEN_VARIANTS,
    gold: false,
    phase: i * 2.3,
    xN: [0.1, 0.9, 0.16, 0.84, 0.5][i],
    yN: [0.24, 0.5, 0.72, 0.86, 0.05][i],
    size: [1.2, 1.5, 1, 1.1, 0.8][i],
  }));
  let last = 0;
  let time = 0;

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const visible = isVisible();
    canvas.hidden = !visible;
    // Reduced motion: repaint about twice a second, only to follow window resizes.
    if (!visible || (still && now - last < 500)) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!still) time += dt;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!still) backdrop.update(dt, 0.04);
    backdrop.draw(ctx, w, h);
    const r = Math.min(46, Math.max(24, Math.min(w, h) * 0.055));
    for (const a of aliens) {
      if (!still) a.phase += dt;
      const x = a.xN * w + Math.sin(a.phase * 0.5) * 16;
      const y = a.yN * h + Math.cos(a.phase * 0.7) * 12;
      drawAlien(ctx, a as unknown as Alien, x, y, r * a.size, 0, still);
    }
    const s = Math.min(150, Math.min(w, h) * 0.22);
    drawShip(ctx, w / 2, h - s * 0.45, s, { angle: Math.sin(time * 0.6) * 0.12, charge: 0.7, recoil: 0, shield: 0, multiplier: 1 }, time, still);
  };
  requestAnimationFrame(frame);
}
