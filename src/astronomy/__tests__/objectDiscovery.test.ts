import { describe, expect, it } from 'vitest';
import { CelestialDatabase, generateMinorBodyPopulation } from '../CelestialDatabase';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  DISCOVERY_CATEGORIES,
  buildScientificMetadataPreview,
  getDiscoveryAutocomplete,
  searchDiscoveryCatalog,
} from '../objectDiscovery';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';

describe('Scientific Object Discovery System', () => {
  it('searches across Name, Designation, Catalog Number, Mission Name, and Object Type', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);

    // 1. By Name
    const byName = searchDiscoveryCatalog(db, { text: 'Ganymede', searchField: 'name' });
    expect(byName.hits[0]?.body.id).toBe('ganymede');
    expect(byName.hits[0]?.matchedFields).toContain('name');

    // 2. By Designation
    const byDesig = searchDiscoveryCatalog(db, { text: '2004 MN4', searchField: 'designation' });
    expect(byDesig.hits[0]?.body.id).toBe('apophis');
    expect(byDesig.hits[0]?.matchedFields).toContain('designation');

    // 3. By Catalog Number (NORAD, NAIF ID, Asteroid Catalog #)
    const byNorad = searchDiscoveryCatalog(db, { text: 'NORAD:25544', searchField: 'catalog' });
    expect(byNorad.hits[0]?.body.id).toBe('iss');
    expect(byNorad.hits[0]?.matchedFields).toContain('catalog');

    const byNaif = searchDiscoveryCatalog(db, { text: '-170', searchField: 'catalog' });
    expect(byNaif.hits.some((h) => h.body.id === 'jwst')).toBe(true);

    // 4. By Mission Name / Surface Site
    const byMission = searchDiscoveryCatalog(db, { text: 'Apollo 11', searchField: 'mission' });
    const ids = byMission.hits.map((h) => h.body.id);
    expect(ids).toEqual(expect.arrayContaining(['apollo-11-eagle', 'moon']));

    const byRoverSite = searchDiscoveryCatalog(db, { text: 'Jezero Crater', searchField: 'mission' });
    expect(byRoverSite.hits[0]?.body.id).toBe('perseverance');

    // 5. By Object Type
    const byType = searchDiscoveryCatalog(db, { text: 'Deep Space Probe', searchField: 'type' });
    expect(byType.hits.map((h) => h.body.id)).toEqual(
      expect.arrayContaining(['voyager-1', 'new-horizons', 'europa-clipper']),
    );
  });

  it('supports all 7 required category filters accurately', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const res = searchDiscoveryCatalog(db, {});

    for (const cat of DISCOVERY_CATEGORIES) {
      expect(res.categoryCounts[cat.id]).toBeGreaterThan(0);
      const catRes = searchDiscoveryCatalog(db, { category: cat.id, limit: 50 });
      expect(catRes.totalMatches).toBe(res.categoryCounts[cat.id]);
    }

    expect(searchDiscoveryCatalog(db, { category: 'planets' }).totalMatches).toBe(8);
    expect(searchDiscoveryCatalog(db, { category: 'dwarf_planets' }).totalMatches).toBe(5);
    const expectedMoons = CORE_SOLAR_SYSTEM_BODIES.filter((b) => b.category === 'moon').length;
    expect(searchDiscoveryCatalog(db, { category: 'moons' }).totalMatches).toBe(expectedMoons);
  });

  it('filters 25,000+ objects in real time with autocomplete and live scientific previews', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    db.bulkUpsert(generateMinorBodyPopulation(25_000));
    expect(db.size).toBe(CORE_SOLAR_SYSTEM_BODIES.length + 25_000);

    const t0 = performance.now();
    const res = searchDiscoveryCatalog(db, {
      text: 'PHA-10',
      category: 'asteroids',
      onlyPotentiallyHazardous: true,
      limit: 20,
    });
    const auto = getDiscoveryAutocomplete(db, 'KBO-25', { limit: 8 });
    const elapsedMs = performance.now() - t0;

    expect(res.hits.length).toBeGreaterThan(0);
    expect(res.hits.every((h) => h.body.smallBody?.isPotentiallyHazardous)).toBe(true);
    expect(auto.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(250);

    // Verify scientific metadata preview builder with live ephemeris telemetry
    const engine = new ScientificEphemerisEngine();
    const snap = computeAstronomicalTimeSnapshot(Date.UTC(2026, 0, 1));
    const preview = buildScientificMetadataPreview(auto[0].body, db, engine, snap);

    expect(preview.catalogNumbers.length).toBeGreaterThan(0);
    expect(preview.liveTelemetry).not.toBeNull();
    expect(preview.liveTelemetry!.heliocentricDistanceAu).toBeGreaterThan(20);
    expect(preview.smallBodySummary).not.toBeNull();
  }, 15_000);
});
