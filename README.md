# ATLAS — A Living Universe of Exploration

**ATLAS** (`Cygnus-IX Celestial Survey`) is an interactive 3D WebGL universe built with **Three.js**, **TypeScript**, **Vite**, **Vanilla CSS**, and bespoke **GLSL procedural shaders** — with zero external texture or audio assets.

---

## Core Experience & Technical Highlights

### 1. Procedural GLSL Planetary & Cosmic Shaders
- **Aurelia Prime (Super-Terrestrial Carbon-Silicate Anchor):**
  - 5-octave 3D Simplex FBM continental bathymetry and ridged multifractal mountain chains (evaluated in 3D sphere coordinates with zero UV seams).
  - Analytical finite-difference terrain bump normals, Blinn-Phong specular pelagic glint, polar ice caps, and **night-side geothermal filaments & bioluminescent coastal shelves**.
  - Differential swirling trade-wind **cloud deck shader** casting subtle projected cloud shadows onto the surface below.
  - Real-time **ring-plane shadow bands** cast across the winter hemisphere and **live moon-transit umbral/penumbral eclipse shadows**.
- **Distinct Orbiting Worlds:**
  - **Pyrrhus:** Tidally flexed obsidian crust drifting over pulsing incandescent magma fissures (`1,190 K`).
  - **Thalassa:** Cryotectonic sub-glacial ocean carapace with reddish-ochre brine ridges and an active **260-particle south-polar cryovolcanic geyser plume**.
  - **Solstice:** Stratified iron-oxide canyon mesas, reflective evaporite salt flats, and amber CO₂ cirrus haze.
  - **Vespera:** Domain-warped zonal jet streams, a persistent anticyclonic **Great Amber Vortex**, gossamer dust ring, and orbiting rocky shepherd moonlet **Nyx**.
  - **Caelum-7:** Disrupted diamond-allotrope (`lonsdaleite`) faceted core encircled by a tumbling **180-shard instanced crystalline debris halo**.
- **Physical Atmospheric Scattering & Cassini Ring System:**
  - Custom Rayleigh/Mie rim and dusk-terminator scattering shells (`BackSide` additive Fresnel + forward solar Mie halo).
  - Multi-band planetary ring shader with Cassini/Encke resonance gaps, ice-grain sparkle, and **real-time analytical planetary umbral/penumbral shadow casting** with copper penumbral refraction.
- **Deep-Space Environment:**
  - Enclosing 3D galactic emission/absorption nebula dome, **5,600-star Planckian spectral starfield** reacting to camera slew velocity and parallax layers, 3D constellation wireframes, and **Solaris K-IV** anamorphic corona with ACES Filmic HDR bloom.

### 2. Interactive Controls, Physics & Creative Features
- **Keplerian Elliptical Orbits & Moving-Frame Camera Lock:** Solves Kepler's equation (`E - e sin E = M`) in 3D inclined planes with luminous fading orbital wake trails. Selecting any moving body smoothly transfers the camera into that world's local orbital reference frame while preserving free 360° drag-to-orbit and zoom.
- **Live Syzygy / Solar Eclipse Alignment (`E`):** Aligns inner satellites Pyrrhus and Thalassa across the Solaris K-IV light vector to cast live moving umbral shadows across Aurelia Prime.
- **Astrometric Star Chart & Live Polar Orrery (`M`):** Interactive 2D polar radar displaying 5 background constellations, live Keplerian positions, clickable orbital transfers, and a `1.420 GHz` deep-rim anomaly scanner.
- **Planetary Discovery Cartographic Scan:** First-time inspection sweeps a pole-to-pole latitudinal/longitudinal shader scan wave across the world and logs survey progress.
- **Hidden Interactive Easter Egg (`Archive Relic Ω-9`):** An uncataloged tri-axial counter-rotating golden armillary sentinel on a `22.5°` inclined outer halo orbit — discoverable by spotting and clicking its rhythmic golden optical pulse in deep space, decoding its `1.420 GHz` signal in the Star Chart, or pressing `X`.
- **Autonomous Cinematic Mode (`C`) & Generative Web Audio (`Sound`):** Letterboxed virtual camera director cycling through terminator passes, paired with an optional pure Web Audio API harmonic cosmic drone and Lydian selection chimes.

---

## Running Locally

### Prerequisites
- **Node.js** `>= 18` and **npm**

### Install & Start Development Server
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (typically `http://localhost:5173`).

### Production Build & Preview
```bash
npm run build
npm run preview
```

---

## Keyboard & Touch Controls

| Input | Action |
| :--- | :--- |
| **Drag / 1-Finger Touch** | Orbit camera around current focus |
| **Scroll / 2-Finger Pinch** | Smooth damped zoom in & out |
| **Click / Tap World** | Lock onto celestial body & open scientific dossier |
| **`Space`** | Pause / Resume orbital motion |
| **`[` / `]` or `←` / `→`** | Cycle between cataloged celestial bodies |
| **`M`** | Open Astrometric Constellation & Live Orrery Map |
| **`E`** | Trigger live Solar Transit Eclipse alignment |
| **`C`** | Toggle autonomous Cinematic Director mode |
| **`O`** | Toggle orbital trajectories & 3D constellation lines |
| **`R` / `Esc`** | Release lock & reset to wide system overview |
| **`?`** | Toggle controls reference popover |
