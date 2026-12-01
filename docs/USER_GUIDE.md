# AETHER User Guide

Welcome to **AETHER // Eyes on the Solar System** — an interactive browser-based 3D Solar System visualization platform modeled after NASA JPL mission-control software.

## 1. Navigation & Viewport Controls

### Desktop Controls
- **Orbit Camera**: Left-click + drag around the tracked planet, moon, or spacecraft.
- **Pan**: Right-click + drag.
- **Zoom**: Scroll wheel or `+` / `-` buttons on the bottom dock (or keyboard `+`/`-`).
- **Select Object**: Click any 3D celestial body or its floating 2D targeting reticle label.
- **Focus Search**: Press `/` to jump directly to the scientific search box.
- **Play / Pause Time**: Press `Space`.
- **Camera Presets**: Press `1`–`6` or click pills in the top vantage bar (`System`, `Inner`, `Earth–Moon`, `Lunar Pole`, `Saturn`, `Zenith`).
- **6-DOF Free Flight**: Switch to **Free Camera** mode in **Camera** (`WASD` / Arrow keys to move, `Q`/`E` for vertical thrust, `Shift` for boost).

### Mobile & Touch Browser Controls
- **Orbit**: Single-finger drag anywhere on the 3D viewport.
- **Zoom & Pan**: Two-finger pinch-to-zoom and drag.
- **Tap Label / Body**: Focus and open telemetry in the right inspector drawer.

## 2. Scale & Coordinate Reference Modes

Located in the top command strip:
- **True Scale Mode**: 1:1 physical planetary diameters and true relative orbital distances (`100,000 km = 1 unit`). Best with `Fly To` on specific planets/moons.
- **Educational Mode**: Linear AU orbital distance ratios paired with proportional planet diameters for direct visual comparison.
- **Compressed Orbit Mode**: Power-law compressed heliocentric distances and clear moon spacing so inner, outer, and Kuiper Belt systems are readable on one screen.
- **Origin Switch**: Toggle **HELIO** (Sun-centered, NAIF `10`) or **SSB** (Solar System Barycenter, NAIF `0`, showing solar reflex wobble).
- **Frame Switch (Inspector)**: Toggle **ECLIPJ2000** (Ecliptic $\lambda, \beta$) vs **J2000** (ICRF Equatorial Right Ascension `HHh MMm SS.Ss` and Declination `±DD° MM' SS"`).

## 3. Astronomical Time Engine

Located on the bottom control dock:
- **Time Modes**:
  - `HIST`: Historical epochs (e.g., Apollo 11, Voyager 1 Saturn encounter).
  - `LIVE`: Real-time UTC synchronization with pulsing emerald lock.
  - `FUTURE`: Long-horizon orbital forecasting (e.g., 2029 Apophis flyby, +1 century).
- **Timeline Scrubber & Spans**: Drag the epoch slider across windows from `±12h` up to `±50y`, or click the UTC/JD clock readout to open the **Astronomical UTC Calendar & Milestone Picker**.
- **Speed Control**: Choose logarithmic speeds from `1× (1s/s)` to `1 century/s`, reverse direction (`<<`), or click **NOW** to snap back to live UTC.

## 4. Scientific Consoles & Exploration Panels

- **Catalog & System Navigator (Left Drawer)**: Filter by classification (`Planets`, `Moons`, `NEO`, `PHA`, `Comets`, `Telescopes`, `Stations`, etc.), type in the quick filter box, stream `+2,500` or `+10,000` GPU-instanced small bodies, or open **Synthesize Future Planet**.
- **Telemetry & Object Inspector (Right Drawer)**: View SPICE state vectors, physical properties, dynamic seasonal illumination ($L_s$, subsolar coordinates, flux), orbital apsides, lunar Hill/Roche dynamics, and spacecraft DSN link budgets/subsystems/maneuver logs.
- **Discover**: Full-catalog multi-field search (`Name`, `Designation`, `Catalog #`, `Mission`, `Type`) with autocomplete and real-time orbital previews.
- **Missions**: Explore all 8 spacecraft categories (`Earth Sats`, `Telescopes`, `Stations`, `Navigation`, `Deep Space`, `Landers`, `Rovers`, `Orbiters`), toggle History/Future trajectory arcs, deploy a 24-satellite GPS III Walker constellation, and jump to 3D trajectory event markers.
- **Moons**: Inspect planetary satellite systems (Earth, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto) and dynamically register future moons.
- **Data Feeds**: Validate and ingest NASA/JPL/SPICE (`.tpc`), Minor Planet Center, IAU, or CCSDS OEM trajectory datasets with checksums, version history, and one-click rollback.
- **Camera**: Switch between `Orbit`, `Follow`, `Surface Observer`, and `Free Camera`, deploy onto planetary surfaces (e.g., Jezero Crater, Tranquility Base), and manage persistent Camera Bookmarks.
- **Verify (Validation Dashboard)**: Audit ephemeris accuracy against JPL DE440 references, inspect orbital conservation checks, validate SPICE coordinate transforms & time scales, and view Markdown accuracy reports.
