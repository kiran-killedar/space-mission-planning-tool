import { useState, type FormEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import { createFuturePlanetDescriptor } from '../astronomy/planetsCatalog';
import { useSimulationStore } from '../state/simulationStore';
import type { BodyRenderKind } from '../types/astronomy';

const ARCHETYPE_PALETTES: Record<
  string,
  {
    renderKind: BodyRenderKind;
    primary: string;
    secondary: string;
    accent: string;
    deep: string;
    atmo: string;
  }
> = {
  oceanic: {
    renderKind: 'earth_like',
    primary: '#257359',
    secondary: '#76946b',
    accent: '#e8f4ff',
    deep: '#0a2d5e',
    atmo: '#38bdf8',
  },
  desert: {
    renderKind: 'rocky_planet',
    primary: '#c46f3b',
    secondary: '#e5a36c',
    accent: '#f7e5d0',
    deep: '#5b2814',
    atmo: '#f59e0b',
  },
  gas_giant: {
    renderKind: 'gas_giant',
    primary: '#c7a2d6',
    secondary: '#8f68ad',
    accent: '#f4e6ff',
    deep: '#4d3269',
    atmo: '#c084fc',
  },
  ice_giant: {
    renderKind: 'ice_giant',
    primary: '#48c9b0',
    secondary: '#7ce8d2',
    accent: '#d8fcf4',
    deep: '#1d6b5e',
    atmo: '#2dd4bf',
  },
};

export function CustomPlanetModal() {
  const isOpen = useSimulationStore((s) => s.isCustomPlanetOpen);
  const setOpen = useSimulationStore((s) => s.setCustomPlanetOpen);
  const registerCustomBody = useSimulationStore((s) => s.registerCustomBody);

  const [name, setName] = useState('Kepler-442b');
  const [archetype, setArchetype] = useState<'oceanic' | 'desert' | 'gas_giant' | 'ice_giant'>('oceanic');
  const [semiMajorAu, setSemiMajorAu] = useState('2.65');
  const [radiusKm, setRadiusKm] = useState('8400');
  const [periodDays, setPeriodDays] = useState('1120');
  const [hasRings, setHasRings] = useState(true);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const palette = ARCHETYPE_PALETTES[archetype] ?? ARCHETYPE_PALETTES.oceanic;
    const cleanName = name.trim() || 'Exoplanet Alpha';
    const slug = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;

    const descriptor = createFuturePlanetDescriptor({
      id: slug,
      name: cleanName,
      semiMajorAxisAu: Math.max(0.2, Number(semiMajorAu) || 2.5),
      radiusKm: Math.max(500, Number(radiusKm) || 6400),
      orbitalPeriodDays: Math.max(20, Number(periodDays) || 900),
      renderKind: palette.renderKind,
      primaryColor: palette.primary,
      secondaryColor: palette.secondary,
      accentColor: palette.accent,
      deepColor: palette.deep,
      atmosphereColor: palette.atmo,
      hasRings,
    });

    registerCustomBody(descriptor);
    setOpen(false);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Synthesize Future Planet">
      <div className="modal-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16px' }}>
              Synthesize Future Planetary Body
            </h3>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setOpen(false)}
            aria-label="Close modal"
          >
            <X size={14} />
          </button>
        </div>

        <p style={{ margin: '0 0 14px', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Registers a new world into the modular <code className="mono">BodyCatalogRegistry</code> and
          instantiates its procedural shader, atmosphere, ring system, and Keplerian orbit live.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="planet-name">Designation / Name</label>
            <input
              id="planet-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="planet-archetype">Planetary Archetype</label>
            <select
              id="planet-archetype"
              value={archetype}
              onChange={(e) =>
                setArchetype(e.target.value as 'oceanic' | 'desert' | 'gas_giant' | 'ice_giant')
              }
            >
              <option value="oceanic">Oceanic Terrestrial (Earth-like)</option>
              <option value="desert">Arid Silicate World (Rocky)</option>
              <option value="gas_giant">Banded Gas Giant</option>
              <option value="ice_giant">Methane Ice Giant</option>
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            <div className="form-field">
              <label htmlFor="planet-au">Orbit (AU)</label>
              <input
                id="planet-au"
                type="number"
                step="0.05"
                min="0.2"
                max="50"
                value={semiMajorAu}
                onChange={(e) => setSemiMajorAu(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="planet-radius">Radius (km)</label>
              <input
                id="planet-radius"
                type="number"
                step="100"
                min="500"
                max="120000"
                value={radiusKm}
                onChange={(e) => setRadiusKm(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="planet-period">Period (d)</label>
              <input
                id="planet-period"
                type="number"
                step="10"
                min="20"
                max="100000"
                value={periodDays}
                onChange={(e) => setPeriodDays(e.target.value)}
              />
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: 'var(--text-secondary)',
              marginBottom: '16px',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={hasRings}
              onChange={(e) => setHasRings(e.target.checked)}
            />
            Generate translucent planetary ring system
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="hud-icon-btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="hud-icon-btn active" style={{ padding: '7px 14px' }}>
              Inject &amp; Focus World
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
