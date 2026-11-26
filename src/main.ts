import './style.css';
import { AtlasEngine } from './scene/AtlasEngine';
import { HudController } from './ui/HudController';

declare global {
  interface Window {
    __ATLAS__?: AtlasEngine;
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('atlas-canvas') as HTMLCanvasElement | null;
  const veil = document.getElementById('loading-veil');
  const statusEl = document.getElementById('loading-status');
  const fallback = document.getElementById('webgl-fallback');
  const fallbackMsg = document.getElementById('webgl-error-msg');

  if (!canvas) return;

  try {
    let hud: HudController | null = null;

    const engine = new AtlasEngine(canvas, {
      onStateChange: (snapshot) => {
        hud?.syncState(snapshot);
      },
      onLabelsUpdate: (labels) => {
        hud?.updateFrameTelemetry(labels);
      },
      onDiscovery: (body, isEasterEgg) => {
        hud?.showDiscoveryToast(body, isEasterEgg);
      },
    });

    hud = new HudController(engine);
    window.__ATLAS__ = engine;

    if (statusEl) {
      statusEl.textContent = 'Synchronizing Keplerian ephemerides…';
    }

    // Pre-compile all custom GLSL shaders prior to lifting the curtain
    engine.renderer.compile(engine.scene, engine.cameraRig.camera);
    engine.start();

    requestAnimationFrame(() => {
      veil?.classList.add('is-ready');
    });
  } catch (err) {
    console.error('ATLAS initialization failed:', err);
    veil?.classList.add('is-ready');
    if (fallback) {
      fallback.hidden = false;
    }
    if (fallbackMsg && err instanceof Error) {
      fallbackMsg.textContent = `Unable to initialize WebGL context (${err.message}). Please ensure WebGL is enabled in your browser settings.`;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
