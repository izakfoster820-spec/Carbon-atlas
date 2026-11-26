import * as THREE from 'three';
import { CONSTELLATION_CATALOG, HOST_STAR_DIRECTION } from '../data/celestialBodies';
import { computeKeplerianPosition } from '../scene/OrbitalTrail';
import type { AtlasEngine } from '../scene/AtlasEngine';

interface ClickTarget {
  id: string;
  x: number;
  y: number;
  r: number;
}

export class ConstellationMap {
  private readonly modalEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly anomalyBtn: HTMLButtonElement;
  private readonly engine: AtlasEngine;

  private isOpen = false;
  private rafId = 0;
  private hitTargets: ClickTarget[] = [];
  private hoveredId: string | null = null;
  private readonly tempVec = new THREE.Vector3();
  private readonly onCloseCallback?: () => void;

  constructor(
    engine: AtlasEngine,
    modalEl: HTMLElement,
    canvas: HTMLCanvasElement,
    anomalyBtn: HTMLButtonElement,
    onCloseCallback?: () => void
  ) {
    this.engine = engine;
    this.modalEl = modalEl;
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D canvas context unavailable for ConstellationMap');
    }
    this.ctx = context;
    this.anomalyBtn = anomalyBtn;
    this.onCloseCallback = onCloseCallback;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = this.getLocalCoords(e);
      let found: string | null = null;
      for (const t of this.hitTargets) {
        if (Math.hypot(x - t.x, y - t.y) <= t.r) {
          found = t.id;
          break;
        }
      }
      this.hoveredId = found;
      this.canvas.style.cursor = found ? 'pointer' : 'crosshair';
    });

    this.canvas.addEventListener('click', (e) => {
      const { x, y } = this.getLocalCoords(e);
      for (const t of this.hitTargets) {
        if (Math.hypot(x - t.x, y - t.y) <= t.r) {
          this.engine.selectBody(t.id);
          this.close();
          break;
        }
      }
    });

    this.anomalyBtn.addEventListener('click', () => {
      this.engine.unlockAndFocusEasterEgg();
      this.close();
    });
  }

  private getLocalCoords(e: PointerEvent | MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  public isVisible(): boolean {
    return this.isOpen;
  }

  public toggle(): boolean {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
    return this.isOpen;
  }

  public open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.modalEl.classList.add('is-open');
    this.modalEl.setAttribute('aria-hidden', 'false');
    const loop = () => {
      if (!this.isOpen) return;
      this.draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.draw();
    this.rafId = requestAnimationFrame(loop);
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.modalEl.classList.remove('is-open');
    this.modalEl.setAttribute('aria-hidden', 'true');
    cancelAnimationFrame(this.rafId);
    this.onCloseCallback?.();
  }

  private draw(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(300, Math.floor(rect.height));

    if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const maxR = Math.min(width, height) * 0.45;
    const orreryScale = (maxR * 0.72) / 102.0; // fits 96-unit outer anomaly orbit cleanly

    const snap = this.engine.getSnapshot();
    const desiredBtnText = snap.easterEggUnlocked
      ? 'Focus Archive Relic Ω-9'
      : 'Decode 1.420 GHz Rim Signal';
    if (this.anomalyBtn.textContent !== desiredBtnText) {
      this.anomalyBtn.textContent = desiredBtnText;
    }

    // 1. Subtle Polar Coordinate Reticle Rings & Azimuth Ticks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (const frac of [0.22, 0.44, 0.68, 0.78, 0.98]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // Degree ticks along outer meridian
    ctx.fillStyle = 'rgba(186, 204, 222, 0.45)';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = 0; deg < 360; deg += 15) {
      const rad = THREE.MathUtils.degToRad(deg - 90);
      const rIn = deg % 45 === 0 ? maxR * 0.94 : maxR * 0.96;
      ctx.strokeStyle = deg % 45 === 0 ? 'rgba(230, 184, 115, 0.35)' : 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * rIn, cy + Math.sin(rad) * rIn);
      ctx.lineTo(cx + Math.cos(rad) * maxR * 0.98, cy + Math.sin(rad) * maxR * 0.98);
      ctx.stroke();

      if (deg % 90 === 0) {
        const labelR = maxR * 1.045;
        ctx.fillText(`${String(deg).padStart(3, '0')}°`, cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR);
      }
    }

    // 2. Solar Illumination Vector & Umbral Shadow Cone Indicator
    const sunAngle = Math.atan2(HOST_STAR_DIRECTION.z, HOST_STAR_DIRECTION.x);
    const sunTipX = cx + Math.cos(sunAngle) * (maxR * 0.75);
    const sunTipY = cy + Math.sin(sunAngle) * (maxR * 0.75);

    const grad = ctx.createLinearGradient(sunTipX, sunTipY, cx, cy);
    grad.addColorStop(0, 'rgba(240, 201, 135, 0.26)');
    grad.addColorStop(1, 'rgba(240, 201, 135, 0.0)');
    ctx.strokeStyle = grad;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sunTipX, sunTipY);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#f0c987';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText('SOLARIS K-IV →', sunTipX, sunTipY - 10);

    // 3. Outer Celestial Ring: Named Constellations
    const constRingInner = maxR * 0.80;
    const constRingSpan = maxR * 0.14;

    for (const fig of CONSTELLATION_CATALOG) {
      const projected = fig.stars.map((s) => {
        const a = THREE.MathUtils.degToRad(s.raDeg - 90);
        const r = constRingInner + ((s.decDeg + 55) / 110) * constRingSpan;
        return {
          x: cx + Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
          mag: s.magnitude,
          color: s.color,
        };
      });

      ctx.strokeStyle = 'rgba(120, 198, 216, 0.28)';
      ctx.lineWidth = 1;
      for (const [i, j] of fig.segments) {
        ctx.beginPath();
        ctx.moveTo(projected[i].x, projected[i].y);
        ctx.lineTo(projected[j].x, projected[j].y);
        ctx.stroke();
      }

      for (const p of projected) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.4, 3.3 - p.mag * 0.65), 0, Math.PI * 2);
        ctx.fill();
      }

      // Constellation Title near centroid
      const avgX = projected.reduce((acc, p) => acc + p.x, 0) / projected.length;
      const avgY = projected.reduce((acc, p) => acc + p.y, 0) / projected.length;
      ctx.fillStyle = 'rgba(162, 194, 214, 0.58)';
      ctx.font = 'italic 11px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(fig.name, avgX, avgY - 10);
    }

    // 4. Inner Live Orrery: Keplerian Ellipses & Interactive World Markers
    const liveBodies = this.engine.getLiveBodyPositions();
    this.hitTargets = [];

    for (const item of liveBodies) {
      const { data, x, z, isSelected } = item;
      const isHidden = Boolean(data.isHiddenEasterEgg && !snap.easterEggUnlocked);

      // Draw orbital path
      if (!data.isCentral && data.orbit.semiMajorAxis > 0) {
        ctx.beginPath();
        const segs = 120;
        for (let i = 0; i <= segs; i++) {
          const m = (i / segs) * Math.PI * 2;
          computeKeplerianPosition(data.orbit, m, this.tempVec);
          const px = cx + this.tempVec.x * orreryScale;
          const py = cy + this.tempVec.z * orreryScale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        if (isHidden) {
          ctx.setLineDash([2, 6]);
          ctx.strokeStyle = 'rgba(240, 201, 125, 0.16)';
        } else {
          ctx.setLineDash([]);
          ctx.strokeStyle = isSelected
            ? 'rgba(230, 184, 115, 0.55)'
            : 'rgba(255, 255, 255, 0.14)';
        }
        ctx.lineWidth = isSelected ? 1.4 : 1.0;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Planet live marker
      const px = cx + x * orreryScale;
      const py = cy + z * orreryScale;
      const dotR = data.isCentral ? 7.5 : Math.max(3.8, data.radius * 1.45);
      const isHovered = this.hoveredId === data.id;

      this.hitTargets.push({ id: data.id, x: px, y: py, r: Math.max(15, dotR + 9) });

      if (isHidden) {
        const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(performance.now() * 0.004));
        ctx.strokeStyle = `rgba(240, 201, 125, ${pulse * 0.8})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, 6 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#f0c97d';
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(240, 201, 125, 0.78)';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText('SIGNAL // 1.42 GHz', px, py - 12);
        continue;
      }

      if (isSelected || isHovered) {
        ctx.strokeStyle = data.accentColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, dotR + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = data.accentColor;
      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isSelected ? '#ffffff' : 'rgba(232, 240, 248, 0.85)';
      ctx.font = isSelected ? '500 11px "Space Grotesk", sans-serif' : '11px "Space Grotesk", sans-serif';
      ctx.fillText(data.name, px, py - dotR - 9);
    }

    ctx.restore();
  }
}
