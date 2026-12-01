import {
  CelestialDatabase,
  type CelestialQueryFilter,
  type CelestialQueryResult,
} from './CelestialDatabase';
import type { CelestialBodyDescriptor, ObjectClassification } from '../types/astronomy';

/**
 * Scalable catalog registry backed by CelestialDatabase supporting tens of
 * thousands of indexed objects, faceted search, and dynamic lazy registration.
 */
export class BodyCatalogRegistry {
  public readonly database: CelestialDatabase;

  constructor(initialBodies: readonly CelestialBodyDescriptor[] = []) {
    this.database = new CelestialDatabase(initialBodies);
  }

  public get size(): number {
    return this.database.size;
  }

  public getAll(): CelestialBodyDescriptor[] {
    return this.database.getAll();
  }

  public getHeroBodies(): CelestialBodyDescriptor[] {
    return this.database.getHeroBodies();
  }

  public getInstancedBodies(): CelestialBodyDescriptor[] {
    return this.database.getInstancedBodies();
  }

  public getById(id: string): CelestialBodyDescriptor | undefined {
    return this.database.getById(id);
  }

  public getByNaifId(naifId: number): CelestialBodyDescriptor | undefined {
    return this.database.getByNaifId(naifId);
  }

  public getChildren(parentId: string | null): CelestialBodyDescriptor[] {
    return this.database.getChildren(parentId);
  }

  public getClassificationCounts(): Record<ObjectClassification, number> {
    return this.database.getClassificationCounts();
  }

  public query(filter: CelestialQueryFilter): CelestialQueryResult {
    return this.database.query(filter);
  }

  public registerBody(descriptor: CelestialBodyDescriptor): void {
    if (descriptor.parentId && !this.database.getById(descriptor.parentId)) {
      throw new Error(
        `Cannot register "${descriptor.id}": parentId "${descriptor.parentId}" does not exist.`,
      );
    }
    this.database.upsert(descriptor);
  }

  public bulkRegister(descriptors: readonly CelestialBodyDescriptor[]): void {
    this.database.bulkUpsert(descriptors);
  }

  public unregisterBody(id: string): boolean {
    return this.database.remove(id);
  }
}
