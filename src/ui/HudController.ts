import { CELESTIAL_BODIES } from '../data/celestialBodies';
import type { AtlasEngine } from '../scene/AtlasEngine';
import type {
  CelestialBodyData,
  ProjectedBodyLabel,
  SimulationStateSnapshot,
} from '../types';
import { ConstellationMap } from './ConstellationMap';

export class HudController {
  private readonly engine: AtlasEngine;
  private readonly starChart: ConstellationMap;

  // Top telemetry & actions
  private readonly epochValueEl: HTMLElement;
  private readonly surveyCountEl: HTMLElement;
  private readonly eclipseBadgeEl: HTMLElement;

  private readonly btnStarChart: HTMLButtonElement;
  private readonly btnEclipse: HTMLButtonElement;
  private readonly btnOrbits: HTMLButtonElement;
  private readonly btnCinematic: HTMLButtonElement;
  private readonly btnResetCam: HTMLButtonElement;
  private readonly btnAudio: HTMLButtonElement;
  private readonly btnHelp: HTMLButtonElement;

  // Bottom orbital & world dock
  private readonly btnPlayPause: HTMLButtonElement;
  private readonly speedSlider: HTMLInputElement;
  private readonly speedReadout: HTMLElement;
  private readonly speedPresetBtns: NodeListOf<HTMLButtonElement>;
  private readonly worldNavList: HTMLElement;
  private readonly btnPrevWorld: HTMLButtonElement;
  private readonly btnNextWorld: HTMLButtonElement;

  // Planet dossier panel
  private readonly dossierPanel: HTMLElement;
  private readonly btnCloseDossier: HTMLButtonElement;
  private readonly btnToggleCompact: HTMLButtonElement;
  private readonly btnLowOrbit: HTMLButtonElement;
  private readonly btnReleaseLock: HTMLButtonElement;

  private readonly dDesignation: HTMLElement;
  private readonly dName: HTMLElement;
  private readonly dSubtitle: HTMLElement;
  private readonly dClassification: HTMLElement;
  private readonly dDescription: HTMLElement;
  private readonly dSurfaceNote: HTMLElement;
  private readonly dMetricsGrid: HTMLElement;
  private readonly dPressure: HTMLElement;
  private readonly dAtmoSummary: HTMLElement;
  private readonly dAtmoBar: HTMLElement;
  private readonly dAtmoLegend: HTMLElement;

  // Spatial labels, discovery toast, help popover, cinema bar
  private readonly labelLayer: HTMLElement;
  private readonly labelElements = new Map<string, HTMLButtonElement>();
  private readonly discoveryToast: HTMLElement;
  private readonly toastCategory: HTMLElement;
  private readonly toastTitle: HTMLElement;
  private readonly helpPopover: HTMLElement;
  private readonly btnCloseHelp: HTMLButtonElement;

  private readonly cinemaOverlay: HTMLElement;
  private readonly cinemaWorldTitle: HTMLElement;
  private readonly cinemaWorldSub: HTMLElement;
  private readonly btnExitCinema: HTMLButtonElement;

  private lastRenderedBodyId: string | null = '__init__';
  private lastEasterEggState = false;
  private lastDiscoveredCount = -1;
  private toastTimer = 0;

  constructor(engine: AtlasEngine) {
    this.engine = engine;

    const q = <T extends HTMLElement>(id: string): T => {
      const el = document.getElementById(id) as T | null;
      if (!el) throw new Error(`Missing HUD element #${id}`);
      return el;
    };

    this.epochValueEl = q('hud-epoch-val');
    this.surveyCountEl = q('hud-survey-val');
    this.eclipseBadgeEl = q('hud-eclipse-badge');

    this.btnStarChart = q('btn-star-chart');
    this.btnEclipse = q('btn-eclipse');
    this.btnOrbits = q('btn-orbits');
    this.btnCinematic = q('btn-cinematic');
    this.btnResetCam = q('btn-reset-camera');
    this.btnAudio = q('btn-audio');
    this.btnHelp = q('btn-help');

    this.btnPlayPause = q('btn-play-pause');
    this.speedSlider = q('input-speed-slider');
    this.speedReadout = q('hud-speed-val');
    this.speedPresetBtns = document.querySelectorAll<HTMLButtonElement>('[data-speed-preset]');
    this.worldNavList = q('world-nav-list');
    this.btnPrevWorld = q('btn-prev-world');
    this.btnNextWorld = q('btn-next-world');

    this.dossierPanel = q('planet-dossier');
    this.btnCloseDossier = q('btn-close-dossier');
    this.btnToggleCompact = q('btn-compact-dossier');
    this.btnLowOrbit = q('btn-low-orbit');
    this.btnReleaseLock = q('btn-release-lock');

    this.dDesignation = q('dossier-designation');
    this.dName = q('dossier-name');
    this.dSubtitle = q('dossier-subtitle');
    this.dClassification = q('dossier-classification');
    this.dDescription = q('dossier-description');
    this.dSurfaceNote = q('dossier-surface-note');
    this.dMetricsGrid = q('dossier-metrics');
    this.dPressure = q('dossier-pressure');
    this.dAtmoSummary = q('dossier-atmo-summary');
    this.dAtmoBar = q('dossier-atmo-bar');
    this.dAtmoLegend = q('dossier-atmo-legend');

    this.labelLayer = q('spatial-label-layer');
    this.discoveryToast = q('discovery-toast');
    this.toastCategory = q('toast-category');
    this.toastTitle = q('toast-title');
    this.helpPopover = q('help-popover');
    this.btnCloseHelp = q('btn-close-help');

    this.cinemaOverlay = q('cinema-overlay');
    this.cinemaWorldTitle = q('cinema-world-title');
    this.cinemaWorldSub = q('cinema-world-sub');
    this.btnExitCinema = q('btn-exit-cinema');

    // Initialize Astrometric Constellation & Orrery Map
    const mapModal = q('constellation-modal');
    const mapCanvas = q<HTMLCanvasElement>('constellation-canvas');
    const btnCloseMap = q<HTMLButtonElement>('btn-close-map');
    const btnAnomaly = q<HTMLButtonElement>('btn-scan-anomaly');
    this.starChart = new ConstellationMap(this.engine, mapModal, mapCanvas, btnAnomaly, () => {
      this.btnStarChart.classList.remove('is-active');
    });

    btnCloseMap.addEventListener('click', () => this.starChart.close());
    mapModal.addEventListener('click', (e) => {
      if (e.target === mapModal) this.starChart.close();
    });

    this.initSpatialLabels();
    this.bindControls();
    this.syncState(this.engine.getSnapshot());
  }

  private initSpatialLabels(): void {
    for (const body of CELESTIAL_BODIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spatial-marker';
      btn.id = `spatial-marker-${body.id}`;
      btn.style.setProperty('--marker-accent', body.accentColor);
      btn.innerHTML = `
        <span class="spatial-reticle" aria-hidden="true"></span>
        <span class="spatial-text">
          <span class="spatial-name">${body.name}</span>
          <span class="spatial-code">${body.science.designation}</span>
        </span>
      `;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.engine.selectBody(body.id);
      });
      this.labelLayer.appendChild(btn);
      this.labelElements.set(body.id, btn);
    }
  }

  private bindControls(): void {
    this.btnStarChart.addEventListener('click', () => {
      const open = this.starChart.toggle();
      this.btnStarChart.classList.toggle('is-active', open);
    });

    this.btnEclipse.addEventListener('click', () => {
      this.engine.triggerSolarEclipse();
    });

    this.btnOrbits.addEventListener('click', () => {
      this.engine.toggleOrbits();
    });

    this.btnCinematic.addEventListener('click', () => {
      this.engine.toggleCinematicMode();
    });

    this.btnExitCinema.addEventListener('click', () => {
      if (this.engine.cameraRig.isCinematicActive()) {
        this.engine.toggleCinematicMode();
      }
    });

    this.btnResetCam.addEventListener('click', () => {
      this.engine.resetCamera();
    });

    this.btnAudio.addEventListener('click', () => {
      const active = this.engine.audio.toggle();
      this.btnAudio.classList.toggle('is-active', active);
      this.btnAudio.setAttribute('aria-pressed', String(active));
      const label = this.btnAudio.querySelector('.btn-label');
      if (label) label.textContent = active ? 'Sound On' : 'Sound';
    });

    this.btnHelp.addEventListener('click', () => {
      this.helpPopover.classList.toggle('is-open');
    });
    this.btnCloseHelp.addEventListener('click', () => {
      this.helpPopover.classList.remove('is-open');
    });

    this.btnPlayPause.addEventListener('click', () => {
      this.engine.togglePause();
    });

    this.speedSlider.addEventListener('input', () => {
      const val = parseFloat(this.speedSlider.value);
      this.engine.setTimeScale(val);
    });

    this.speedPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = parseFloat(btn.dataset.speedPreset || '1');
        this.engine.setTimeScale(s);
      });
    });

    this.btnPrevWorld.addEventListener('click', () => {
      this.engine.navigateRelative(-1);
    });

    this.btnNextWorld.addEventListener('click', () => {
      this.engine.navigateRelative(1);
    });

    this.btnCloseDossier.addEventListener('click', () => {
      this.dossierPanel.classList.remove('is-open');
      this.engine.cameraRig.setDossierOpen(false);
    });

    this.btnToggleCompact.addEventListener('click', () => {
      const minimized = this.dossierPanel.classList.toggle('is-minimized');
      this.btnToggleCompact.textContent = minimized ? 'Expand' : 'Compact';
    });

    this.btnLowOrbit.addEventListener('click', () => {
      this.engine.zoomFocusedLowOrbit();
    });

    this.btnReleaseLock.addEventListener('click', () => {
      this.engine.resetCamera();
    });

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          this.engine.togglePause();
          break;
        case 'c':
          this.engine.toggleCinematicMode();
          break;
        case 'r':
          this.engine.resetCamera();
          break;
        case 'm':
          this.btnStarChart.classList.toggle('is-active', this.starChart.toggle());
          break;
        case 'e':
          this.engine.triggerSolarEclipse();
          break;
        case 'o':
          this.engine.toggleOrbits();
          break;
        case 'x':
          this.engine.unlockAndFocusEasterEgg();
          break;
        case 'arrowright':
        case ']':
          this.engine.navigateRelative(1);
          break;
        case 'arrowleft':
        case '[':
          this.engine.navigateRelative(-1);
          break;
        case '?':
          this.helpPopover.classList.toggle('is-open');
          break;
        case 'escape':
          if (this.starChart.isVisible()) {
            this.starChart.close();
            this.btnStarChart.classList.remove('is-active');
          } else if (this.helpPopover.classList.contains('is-open')) {
            this.helpPopover.classList.remove('is-open');
          } else if (this.engine.cameraRig.isCinematicActive()) {
            this.engine.toggleCinematicMode();
          } else {
            this.engine.resetCamera();
          }
          break;
      }
    });
  }

  public syncState(snap: SimulationStateSnapshot): void {
    // 1. Update survey & telemetry badges
    this.surveyCountEl.textContent = `${snap.discoveredIds.length} / ${snap.totalDiscoverable}`;
    this.eclipseBadgeEl.hidden = !snap.isEclipseActive;

    // 2. Sync top action active states
    this.btnOrbits.classList.toggle('is-active', snap.showOrbits);
    this.btnOrbits.setAttribute('aria-pressed', String(snap.showOrbits));
    this.btnCinematic.classList.toggle('is-active', snap.isCinematic);
    this.btnCinematic.setAttribute('aria-pressed', String(snap.isCinematic));

    // 3. Cinematic Mode UI choreography
    document.body.classList.toggle('is-cinematic', snap.isCinematic);
    this.cinemaOverlay.setAttribute('aria-hidden', String(!snap.isCinematic));
    if (snap.selectedBodyId) {
      const cBody = CELESTIAL_BODIES.find((b) => b.id === snap.selectedBodyId);
      if (cBody) {
        this.cinemaWorldTitle.textContent = cBody.name;
        this.cinemaWorldSub.textContent = `${cBody.science.designation} — ${cBody.subtitle}`;
      }
    } else {
      this.cinemaWorldTitle.textContent = 'Cygnus-IX System';
      this.cinemaWorldSub.textContent = 'Wide Barycentric Survey';
    }

    // 4. Sync Play/Pause & Speed Controls
    this.btnPlayPause.setAttribute('aria-pressed', String(snap.isPaused));
    this.btnPlayPause.title = snap.isPaused ? 'Resume orbital motion (Space)' : 'Pause orbital motion (Space)';
    this.btnPlayPause.innerHTML = snap.isPaused
      ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Resume</span>`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg><span>Pause</span>`;

    this.speedSlider.value = String(snap.timeScale);
    this.speedReadout.textContent = `${snap.timeScale.toFixed(1)}×`;
    this.speedPresetBtns.forEach((btn) => {
      const p = parseFloat(btn.dataset.speedPreset || '1');
      btn.classList.toggle('is-active', Math.abs(p - snap.timeScale) < 0.08);
    });

    // 5. Rebuild or update World Navigator strip when discovery/selection changes
    if (
      this.lastEasterEggState !== snap.easterEggUnlocked ||
      this.lastDiscoveredCount !== snap.discoveredIds.length ||
      this.lastRenderedBodyId !== snap.selectedBodyId
    ) {
      this.renderWorldNavigator(snap);
      this.lastEasterEggState = snap.easterEggUnlocked;
      this.lastDiscoveredCount = snap.discoveredIds.length;
    }

    // 6. Update Dossier Panel when selected body changes
    if (this.lastRenderedBodyId !== snap.selectedBodyId) {
      this.lastRenderedBodyId = snap.selectedBodyId;
      if (snap.selectedBodyId) {
        const body = CELESTIAL_BODIES.find((b) => b.id === snap.selectedBodyId);
        if (body) {
          this.populateDossier(body);
          this.dossierPanel.classList.add('is-open');
          this.engine.cameraRig.setDossierOpen(true);
        }
      } else {
        this.dossierPanel.classList.remove('is-open');
        this.engine.cameraRig.setDossierOpen(false);
      }
    }
  }

  private renderWorldNavigator(snap: SimulationStateSnapshot): void {
    this.worldNavList.innerHTML = '';
    const discoveredSet = new Set(snap.discoveredIds);

    for (const body of CELESTIAL_BODIES) {
      if (body.isHiddenEasterEgg && !snap.easterEggUnlocked) {
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `nav-body-${body.id}`;
      const isSelected = snap.selectedBodyId === body.id;
      const isDiscovered = discoveredSet.has(body.id);

      btn.className = `world-chip${isSelected ? ' is-selected' : ''}${isDiscovered ? ' is-discovered' : ''}`;
      btn.style.setProperty('--chip-color', body.accentColor);
      btn.innerHTML = `
        <span class="world-orb" aria-hidden="true"></span>
        <span class="world-chip-name">${body.name}</span>
      `;
      btn.addEventListener('click', () => {
        this.engine.selectBody(body.id);
      });
      this.worldNavList.appendChild(btn);
    }
  }

  private populateDossier(body: CelestialBodyData): void {
    this.dossierPanel.style.setProperty('--dossier-accent', body.accentColor);
    this.dDesignation.textContent = body.science.designation;
    this.dName.textContent = body.name;
    this.dSubtitle.textContent = body.subtitle;
    this.dClassification.textContent = body.science.classification;
    this.dDescription.textContent = body.description;
    this.dSurfaceNote.textContent = body.surfaceNote;

    const metrics: Array<[string, string]> = [
      ['Mass', body.science.mass],
      ['Mean Radius', body.science.radiusKm],
      ['Orbital Period', body.science.orbitalPeriod],
      ['Semi-Major Axis', body.science.semiMajorAxisAu],
      ['Surface Gravity', body.science.surfaceGravity],
      ['Equilibrium Temp', body.science.equilibriumTemp],
    ];

    this.dMetricsGrid.innerHTML = metrics
      .map(
        ([label, val]) => `
        <div class="metric-cell">
          <span class="metric-label">${label}</span>
          <span class="metric-val">${val}</span>
        </div>
      `
      )
      .join('');

    this.dPressure.textContent = body.science.surfacePressure;
    this.dAtmoSummary.textContent = body.science.atmosphereSummary;

    this.dAtmoBar.innerHTML = body.science.atmosphericGases
      .map(
        (g) =>
          `<span class="atmo-segment" style="width:${g.percentage}%; background:${g.color}" title="${g.name}: ${g.percentage}%"></span>`
      )
      .join('');

    this.dAtmoLegend.innerHTML = body.science.atmosphericGases
      .map(
        (g) => `
        <div class="atmo-gas-item">
          <span class="atmo-swatch" style="background:${g.color}"></span>
          <span class="atmo-formula">${g.formula}</span>
          <span class="atmo-pct">${g.percentage.toFixed(1)}%</span>
        </div>
      `
      )
      .join('');
  }

  public updateFrameTelemetry(labels: ProjectedBodyLabel[]): void {
    const snap = this.engine.getSnapshot();
    this.epochValueEl.textContent = `DAY ${(1420.0 + snap.simulationDays).toFixed(1)}`;

    for (const lbl of labels) {
      const el = this.labelElements.get(lbl.id);
      if (!el) continue;

      // Hide label for currently close-up selected planet so 3D surface stays completely unobstructed
      const hideCloseFocused = lbl.isSelected && lbl.distance < 32;
      const show = lbl.visible && !hideCloseFocused && !snap.isCinematic;

      if (!show) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const nameNode = el.querySelector('.spatial-name');
      if (nameNode && nameNode.textContent !== lbl.name) {
        nameNode.textContent = lbl.name;
      }

      el.classList.toggle('is-hovered', lbl.isHovered);
      el.classList.toggle('is-selected', lbl.isSelected);
      el.style.opacity = lbl.isHovered || lbl.isSelected ? '1' : '0.74';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0)`;
    }
  }

  public showDiscoveryToast(body: CelestialBodyData, isEasterEgg: boolean): void {
    window.clearTimeout(this.toastTimer);
    this.toastCategory.textContent = isEasterEgg
      ? 'DEEP-RIM ANOMALY DECODED'
      : 'CELESTIAL SURVEY LOGGED';
    this.toastTitle.textContent = `${body.name} — ${body.science.classification}`;
    this.discoveryToast.classList.add('is-visible');

    this.toastTimer = window.setTimeout(() => {
      this.discoveryToast.classList.remove('is-visible');
    }, 4200);
  }
}
