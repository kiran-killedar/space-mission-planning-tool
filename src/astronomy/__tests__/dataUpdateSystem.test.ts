import { describe, expect, it } from 'vitest';
import { BodyCatalogRegistry, CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import {
  DatasetUpdateManager,
  getBuiltInDatasetFeeds,
  parseMpcDatasetText,
  parseRawDatasetPayload,
  parseSpiceTextKernel,
} from '../dataUpdateSystem';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import { searchDiscoveryCatalog } from '../objectDiscovery';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';
import type { DatasetProviderType } from '../../types/astronomy';

describe('Dynamic Astronomical Data Update System', () => {
  it('ingests datasets from all 6 authorities (NASA, JPL, SPICE, MPC, IAU, Public Mission) with provenance', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    const engine = new ScientificEphemerisEngine();
    const manager = new DatasetUpdateManager();
    const feeds = getBuiltInDatasetFeeds();

    const expectedProviders: DatasetProviderType[] = [
      'NASA',
      'JPL',
      'SPICE',
      'MPC',
      'IAU',
      'PUBLIC_MISSION',
    ];
    for (const provider of expectedProviders) {
      expect(feeds.some((f) => f.provider === provider)).toBe(true);
    }

    const baselineCount = registry.size;
    for (const feed of feeds) {
      const res = manager.ingestPackage(feed.pkg, registry, engine);
      expect(res.accepted).toBe(true);
      expect(res.report.valid).toBe(true);
      expect(res.versionRecord?.provider).toBe(feed.provider);
      expect(res.versionRecord?.checksum).toMatch(/^fnv1a-/);
    }

    // 1. MPC added 2024 YR4 live into catalog without app redesign & it is immediately searchable
    expect(registry.size).toBe(baselineCount + 1);
    const yr4 = registry.getById('2024-yr4');
    expect(yr4?.provenance?.provider).toBe('MPC');
    expect(yr4?.provenance?.version).toBe('2026.11.1');
    const found = searchDiscoveryCatalog(registry.database, { text: '2024 YR4' });
    expect(found.hits[0]?.body.id).toBe('2024-yr4');

    // 2. JPL Horizons table registered & active in ephemeris engine for Apophis
    const sys = engine.computeSystemState(
      registry.getHeroBodies(),
      computeAstronomicalTimeSnapshot(Date.UTC(2026, 0, 1)),
    );
    expect(sys.get('apophis')?.ephemerisSource).toBe('JPL-HORIZONS-HERMITE');

    // 3. SPICE PCK updated Mars & Saturn volumetric mean radii with SPICE provenance
    const mars = registry.getById('mars');
    expect(mars?.physical.radiusKm).toBeCloseTo(Math.cbrt(3396.19 * 3396.19 * 3376.2), 2);
    expect(mars?.provenance?.updatedFields).toContain('physical');

    // 4. Public Mission feed appended 2026 science events to Voyager 1 and Perseverance
    const v1 = registry.getById('voyager-1');
    expect(v1?.mission?.events.some((e) => e.id === 'v1-2026-dsn-restore')).toBe(true);

    // 5. Version history tracks baseline + all 6 ingested revisions
    expect(manager.getVersionHistory().length).toBe(7);
  });

  it('rejects invalid physical/orbital/Horizons data and prevents duplicate checksum re-ingestion', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    const engine = new ScientificEphemerisEngine();
    const manager = new DatasetUpdateManager();

    const badRes = manager.ingestPackage(
      {
        datasetId: 'bad-pkg',
        datasetName: 'Corrupted Physics Packet',
        provider: 'JPL',
        version: '0.1.0',
        citation: 'Test',
        records: [
          {
            id: 'earth',
            physicalPatch: { radiusKm: -500, albedo: 4.5 },
            orbitPatch: { eccentricity: 1.25 },
          },
        ],
      },
      registry,
      engine,
    );

    expect(badRes.accepted).toBe(false);
    expect(badRes.report.valid).toBe(false);
    expect(badRes.report.errors.length).toBeGreaterThanOrEqual(3);
    // Catalog remains untouched at baseline radius
    expect(registry.getById('earth')?.physical.radiusKm).toBeGreaterThan(6000);

    // Duplicate checksum rejection
    const nasaFeed = getBuiltInDatasetFeeds().find((f) => f.provider === 'NASA')!;
    expect(manager.ingestPackage(nasaFeed.pkg, registry, engine).accepted).toBe(true);
    const dupRes = manager.ingestPackage(nasaFeed.pkg, registry, engine);
    expect(dupRes.accepted).toBe(false);
    expect(dupRes.errorMessage).toMatch(/already active/i);
  });

  it('supports atomic version rollback restoring previous physical constants, orbits, and Horizons tables', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    const engine = new ScientificEphemerisEngine();
    const manager = new DatasetUpdateManager();
    const origCount = registry.size;
    const origBennuEcc = registry.getById('bennu')!.orbit!.eccentricity;

    const mpcFeed = getBuiltInDatasetFeeds().find((f) => f.provider === 'MPC')!;
    const jplFeed = getBuiltInDatasetFeeds().find((f) => f.provider === 'JPL')!;

    const mpcRes = manager.ingestPackage(mpcFeed.pkg, registry, engine);
    const jplRes = manager.ingestPackage(jplFeed.pkg, registry, engine);
    expect(registry.size).toBe(origCount + 1);
    expect(registry.getById('2024-yr4')).toBeDefined();
    expect(engine.horizonsProvider.getTables().some((t) => t.bodyId === 'apophis')).toBe(true);

    // Roll back MPC dataset -> removes 2024 YR4 and restores Bennu eccentricity
    expect(manager.rollbackVersion(mpcRes.versionRecord!.versionId, registry, engine)).toBe(true);
    expect(registry.size).toBe(origCount);
    expect(registry.getById('2024-yr4')).toBeUndefined();
    expect(registry.getById('bennu')?.orbit?.eccentricity).toBeCloseTo(origBennuEcc, 6);

    // Roll back JPL dataset -> removes Apophis Horizons table
    expect(manager.rollbackVersion(jplRes.versionRecord!.versionId, registry, engine)).toBe(true);
    expect(engine.horizonsProvider.getTables().some((t) => t.bodyId === 'apophis')).toBe(false);
  });

  it('parses raw SPICE text PCK kernels and MPC CSV/JSON feeds accurately', () => {
    const spiceRecs = parseSpiceTextKernel(`
      \\begindata
      BODY301_RADII = ( 1738.1 1737.4 1735.9 )
      BODY301_GM = ( 4902.8001 )
    `);
    expect(spiceRecs.length).toBe(1);
    expect(spiceRecs[0].naifId).toBe(301);
    expect(spiceRecs[0].physicalPatch?.radiusKm).toBeCloseTo(1737.13, 1);

    const mpcCsvRecs = parseMpcDatasetText(
      'name,designation,aAu,e,incDeg,H,moidAu\n2025 QX1,2025 QX1,1.42,0.34,8.5,21.2,0.018',
    );
    expect(mpcCsvRecs.length).toBe(1);
    expect(mpcCsvRecs[0].smallBodyPatch?.isPotentiallyHazardous).toBe(true);

    const parsedPkg = parseRawDatasetPayload({
      provider: 'MPC',
      rawText: '2025 QX1,2025 QX1,1.42,0.34,8.5,21.2,0.018',
      version: '2026.1.5',
    });
    expect(parsedPkg.provider).toBe('MPC');
    expect(parsedPkg.records.length).toBe(1);
  });
});
