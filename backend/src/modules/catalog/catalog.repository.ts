import { Inject, Injectable } from '@nestjs/common';
import type { CatalogCountry, ProgramStatus } from '@wayfare/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  type SQL,
} from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  applicationPortals,
  countries,
  deadlines,
  languageRequirements,
  programs,
  requirements,
  universities,
  type CountryRow,
  type DeadlineRow,
  type LanguageRequirementRow,
  type PortalRow,
  type ProgramRow,
  type RequirementRow,
  type UniversityRow,
} from '../../database/schema/index.js';

type Values<T extends { $inferInsert: unknown }> = Omit<
  T['$inferInsert'],
  'id' | 'createdAt' | 'updatedAt'
>;
export type PortalValues = Values<typeof applicationPortals>;
export type UniversityValues = Values<typeof universities>;
export type ProgramValues = Values<typeof programs>;
export type RequirementValues = Omit<Values<typeof requirements>, 'programId'>;
export type LanguageRequirementValues = Omit<
  Values<typeof languageRequirements>,
  'programId'
>;
export type DeadlineValues = Omit<Values<typeof deadlines>, 'programId'>;

export interface UniversityListRow {
  university: UniversityRow;
  countryCode: string;
  countryName: string;
  portalName: string | null;
  programCount: number;
}

export interface ProgramListRow {
  program: ProgramRow;
  university: UniversityRow;
  countryCode: string;
}

export interface ProgramDetailRow extends ProgramListRow {
  portalName: string | null;
}

/** Child facts of a program share this shape: retired rows are kept but never listed. */
/** Writes accept a transaction so the fact and its audit row commit together. */
export type Tx = Pick<Database, 'insert' | 'update' | 'select'>;

type ChildTable =
  typeof requirements | typeof languageRequirements | typeof deadlines;

@Injectable()
export class CatalogRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  // ─── Countries ──────────────────────────────────────────────────────────────

  listCountries(): Promise<CountryRow[]> {
    return this.db.select().from(countries).orderBy(asc(countries.name));
  }

  async findCountryByCode(
    code: CatalogCountry,
  ): Promise<CountryRow | undefined> {
    const [row] = await this.db
      .select()
      .from(countries)
      .where(eq(countries.iso2, code))
      .limit(1);
    return row;
  }

  // ─── Portals ────────────────────────────────────────────────────────────────

  /** Few rows by nature (Uni-Assist, Studielink, university portals), so no paging. */
  listPortals(): Promise<PortalRow[]> {
    return this.db
      .select()
      .from(applicationPortals)
      .orderBy(asc(applicationPortals.name));
  }

  async findPortal(
    id: string,
    tx: Tx = this.db,
  ): Promise<PortalRow | undefined> {
    const [row] = await tx
      .select()
      .from(applicationPortals)
      .where(eq(applicationPortals.id, id))
      .limit(1);
    return row;
  }

  async insertPortal(
    values: PortalValues,
    tx: Tx = this.db,
  ): Promise<PortalRow> {
    const [row] = await tx
      .insert(applicationPortals)
      .values(values)
      .returning();
    if (!row) throw new Error('Portal insert returned no row');
    return row;
  }

  async updatePortal(
    id: string,
    values: PortalValues,
    tx: Tx = this.db,
  ): Promise<PortalRow | undefined> {
    const [row] = await tx
      .update(applicationPortals)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(applicationPortals.id, id))
      .returning();
    return row;
  }

  // ─── Universities ───────────────────────────────────────────────────────────

  private universityQuery() {
    return this.db
      .select({
        university: universities,
        countryCode: countries.iso2,
        countryName: countries.name,
        portalName: applicationPortals.name,
        programCount: count(programs.id),
      })
      .from(universities)
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .leftJoin(
        applicationPortals,
        eq(applicationPortals.id, universities.defaultPortalId),
      )
      .leftJoin(programs, eq(programs.universityId, universities.id))
      .groupBy(universities.id, countries.id, applicationPortals.id);
  }

  listUniversities(filter: {
    cursor?: string | undefined;
    limit: number;
    country?: CatalogCountry | undefined;
  }): Promise<UniversityListRow[]> {
    const where: SQL[] = [];
    if (filter.cursor) where.push(lt(universities.id, filter.cursor));
    if (filter.country) where.push(eq(countries.iso2, filter.country));
    return this.universityQuery()
      .where(and(...where))
      .orderBy(desc(universities.id))
      .limit(filter.limit + 1);
  }

  async findUniversity(id: string): Promise<UniversityListRow | undefined> {
    const [row] = await this.universityQuery()
      .where(eq(universities.id, id))
      .limit(1);
    return row;
  }

  async insertUniversity(
    values: UniversityValues,
    tx: Tx = this.db,
  ): Promise<UniversityRow> {
    const [row] = await tx.insert(universities).values(values).returning();
    if (!row) throw new Error('University insert returned no row');
    return row;
  }

  async updateUniversity(
    id: string,
    values: UniversityValues,
    tx: Tx = this.db,
  ): Promise<UniversityRow | undefined> {
    const [row] = await tx
      .update(universities)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(universities.id, id))
      .returning();
    return row;
  }

  // ─── Programs ───────────────────────────────────────────────────────────────

  listPrograms(filter: {
    cursor?: string | undefined;
    limit: number;
    country?: CatalogCountry | undefined;
    universityId?: string | undefined;
    status?: ProgramStatus | undefined;
  }): Promise<ProgramListRow[]> {
    const where: SQL[] = [];
    if (filter.cursor) where.push(lt(programs.id, filter.cursor));
    if (filter.country) where.push(eq(countries.iso2, filter.country));
    if (filter.universityId)
      where.push(eq(programs.universityId, filter.universityId));
    if (filter.status) where.push(eq(programs.status, filter.status));
    return this.db
      .select({
        program: programs,
        university: universities,
        countryCode: countries.iso2,
      })
      .from(programs)
      .innerJoin(universities, eq(universities.id, programs.universityId))
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .where(and(...where))
      .orderBy(desc(programs.id))
      .limit(filter.limit + 1);
  }

  async findProgram(id: string): Promise<ProgramDetailRow | undefined> {
    const [row] = await this.db
      .select({
        program: programs,
        university: universities,
        countryCode: countries.iso2,
        portalName: applicationPortals.name,
      })
      .from(programs)
      .innerJoin(universities, eq(universities.id, programs.universityId))
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .leftJoin(
        applicationPortals,
        eq(applicationPortals.id, programs.portalId),
      )
      .where(eq(programs.id, id))
      .limit(1);
    return row;
  }

  async insertProgram(
    values: ProgramValues,
    tx: Tx = this.db,
  ): Promise<ProgramRow> {
    const [row] = await tx.insert(programs).values(values).returning();
    if (!row) throw new Error('Program insert returned no row');
    return row;
  }

  async updateProgram(
    id: string,
    values: ProgramValues,
    tx: Tx = this.db,
  ): Promise<ProgramRow | undefined> {
    const [row] = await tx
      .update(programs)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(programs.id, id))
      .returning();
    return row;
  }

  // ─── Program facts ──────────────────────────────────────────────────────────

  listRequirements(programId: string): Promise<RequirementRow[]> {
    return this.listChildren(requirements, programId) as Promise<
      RequirementRow[]
    >;
  }

  listLanguageRequirements(
    programId: string,
  ): Promise<LanguageRequirementRow[]> {
    return this.listChildren(languageRequirements, programId) as Promise<
      LanguageRequirementRow[]
    >;
  }

  listDeadlines(programId: string): Promise<DeadlineRow[]> {
    return this.listDeadlinesFor([programId]);
  }

  private listChildren(table: ChildTable, programId: string) {
    return this.listChildrenFor(table, [programId]);
  }

  // ─── Batch loaders (one query per table for a whole list of programs) ───────

  /** Program rows with university / country / portal for several ids, in no particular order. */
  async findPrograms(ids: readonly string[]): Promise<ProgramDetailRow[]> {
    if (ids.length === 0) return [];
    return this.db
      .select({
        program: programs,
        university: universities,
        countryCode: countries.iso2,
        portalName: applicationPortals.name,
      })
      .from(programs)
      .innerJoin(universities, eq(universities.id, programs.universityId))
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .leftJoin(
        applicationPortals,
        eq(applicationPortals.id, programs.portalId),
      )
      .where(inArray(programs.id, [...ids]));
  }

  listRequirementsFor(ids: readonly string[]): Promise<RequirementRow[]> {
    return this.listChildrenFor(requirements, ids) as Promise<RequirementRow[]>;
  }

  listLanguageRequirementsFor(
    ids: readonly string[],
  ): Promise<LanguageRequirementRow[]> {
    return this.listChildrenFor(languageRequirements, ids) as Promise<
      LanguageRequirementRow[]
    >;
  }

  async listDeadlinesFor(ids: readonly string[]): Promise<DeadlineRow[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(deadlines)
      .where(
        and(inArray(deadlines.programId, [...ids]), isNull(deadlines.retiredAt)),
      )
      .orderBy(asc(deadlines.dueOn), asc(deadlines.id));
  }

  private async listChildrenFor(table: ChildTable, ids: readonly string[]) {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(table)
      .where(and(inArray(table.programId, [...ids]), isNull(table.retiredAt)))
      .orderBy(asc(table.id));
  }

  async insertRequirement(
    programId: string,
    values: RequirementValues,
    tx: Tx = this.db,
  ): Promise<RequirementRow> {
    const [row] = await tx
      .insert(requirements)
      .values({ ...values, programId })
      .returning();
    if (!row) throw new Error('Requirement insert returned no row');
    return row;
  }

  async updateRequirement(
    programId: string,
    id: string,
    values: RequirementValues,
    tx: Tx = this.db,
  ): Promise<RequirementRow | undefined> {
    const [row] = await tx
      .update(requirements)
      .set({ ...values, updatedAt: new Date() })
      .where(this.liveChild(requirements, programId, id))
      .returning();
    return row;
  }

  async insertLanguageRequirement(
    programId: string,
    values: LanguageRequirementValues,
    tx: Tx = this.db,
  ): Promise<LanguageRequirementRow> {
    const [row] = await tx
      .insert(languageRequirements)
      .values({ ...values, programId })
      .returning();
    if (!row) throw new Error('Language requirement insert returned no row');
    return row;
  }

  async updateLanguageRequirement(
    programId: string,
    id: string,
    values: LanguageRequirementValues,
    tx: Tx = this.db,
  ): Promise<LanguageRequirementRow | undefined> {
    const [row] = await tx
      .update(languageRequirements)
      .set({ ...values, updatedAt: new Date() })
      .where(this.liveChild(languageRequirements, programId, id))
      .returning();
    return row;
  }

  async insertDeadline(
    programId: string,
    values: DeadlineValues,
    tx: Tx = this.db,
  ): Promise<DeadlineRow> {
    const [row] = await tx
      .insert(deadlines)
      .values({ ...values, programId })
      .returning();
    if (!row) throw new Error('Deadline insert returned no row');
    return row;
  }

  async updateDeadline(
    programId: string,
    id: string,
    values: DeadlineValues,
    tx: Tx = this.db,
  ): Promise<DeadlineRow | undefined> {
    const [row] = await tx
      .update(deadlines)
      .set({ ...values, updatedAt: new Date() })
      .where(this.liveChild(deadlines, programId, id))
      .returning();
    return row;
  }

  /** Marks a child fact retired. Returns undefined when it doesn't exist or is already retired. */
  async retireChild(
    table: ChildTable,
    programId: string,
    id: string,
    tx: Tx = this.db,
  ): Promise<
    RequirementRow | LanguageRequirementRow | DeadlineRow | undefined
  > {
    const now = new Date();
    const [row] = await tx
      .update(table)
      .set({ retiredAt: now, updatedAt: now })
      .where(this.liveChild(table, programId, id))
      .returning();
    return row;
  }

  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx));
  }

  private liveChild(table: ChildTable, programId: string, id: string) {
    return and(
      eq(table.id, id),
      eq(table.programId, programId),
      isNull(table.retiredAt),
    );
  }

  // ─── Verification support (T6) ──────────────────────────────────────────────

  async findProgramRow(
    id: string,
    tx: Tx = this.db,
  ): Promise<ProgramRow | undefined> {
    const [row] = await tx
      .select()
      .from(programs)
      .where(eq(programs.id, id))
      .limit(1);
    return row;
  }

  /** A requirement, language requirement or deadline by id, retired or not. */
  async findChild(
    table: ChildTable,
    id: string,
    tx: Tx = this.db,
  ): Promise<
    RequirementRow | LanguageRequirementRow | DeadlineRow | undefined
  > {
    const [row] = await tx
      .select()
      .from(table)
      .where(eq(table.id, id))
      .limit(1);
    return row;
  }

  /** Active programs that cite `sourceId` themselves or through a live requirement or deadline. */
  async activeProgramIdsCiting(sourceId: string): Promise<string[]> {
    const viaFacts = (table: ChildTable) =>
      this.db
        .select({ programId: table.programId })
        .from(table)
        .where(and(eq(table.sourceId, sourceId), isNull(table.retiredAt)));
    const [direct, reqs, langs, dates] = await Promise.all([
      this.db
        .select({ programId: programs.id })
        .from(programs)
        .where(
          and(eq(programs.sourceId, sourceId), eq(programs.status, 'active')),
        ),
      viaFacts(requirements),
      viaFacts(languageRequirements),
      viaFacts(deadlines),
    ]);
    const ids = [
      ...new Set(
        [...direct, ...reqs, ...langs, ...dates].map((r) => r.programId),
      ),
    ];
    if (ids.length === 0) return [];
    const active = await this.db
      .select({ id: programs.id })
      .from(programs)
      .where(and(inArray(programs.id, ids), eq(programs.status, 'active')));
    return active.map((r) => r.id);
  }

  /** Every source a program cites: its own and those of its live (not retired) facts. */
  async sourceIdsCitedBy(programId: string, tx: Tx = this.db): Promise<string[]> {
    const viaFacts = (table: ChildTable) =>
      tx
        .select({ sourceId: table.sourceId })
        .from(table)
        .where(and(eq(table.programId, programId), isNull(table.retiredAt)));
    const [own, reqs, langs, dates] = await Promise.all([
      tx
        .select({ sourceId: programs.sourceId })
        .from(programs)
        .where(eq(programs.id, programId)),
      viaFacts(requirements),
      viaFacts(languageRequirements),
      viaFacts(deadlines),
    ]);
    return [
      ...new Set([...own, ...reqs, ...langs, ...dates].map((r) => r.sourceId)),
    ];
  }

  /** Status change only when the row is still in `from` (no lost update between two admins). */
  async setProgramStatusIf(
    id: string,
    from: ProgramRow['status'],
    to: ProgramRow['status'],
    tx: Tx = this.db,
  ): Promise<ProgramRow | undefined> {
    const [row] = await tx
      .update(programs)
      .set({ status: to, updatedAt: new Date() })
      .where(and(eq(programs.id, id), eq(programs.status, from)))
      .returning();
    return row;
  }

  async setProgramStatus(
    id: string,
    status: ProgramRow['status'],
    tx: Tx = this.db,
  ): Promise<ProgramRow | undefined> {
    const [row] = await tx
      .update(programs)
      .set({ status, updatedAt: new Date() })
      .where(eq(programs.id, id))
      .returning();
    return row;
  }

  /** Active programs for students: these degree levels in these countries. */
  async activeProgramIds(filter: {
    degreeLevel: ProgramRow['degreeLevel'];
    countries: string[];
  }): Promise<string[]> {
    if (filter.countries.length === 0) return [];
    const rows = await this.db
      .select({ id: programs.id })
      .from(programs)
      .innerJoin(universities, eq(universities.id, programs.universityId))
      .innerJoin(countries, eq(countries.id, universities.countryId))
      .where(
        and(
          // Programs being re-checked stay visible (flagged), so they never vanish from a
          // student's matches, shortlist or roadmap without a word.
          inArray(programs.status, ['active', 'needs_reverification']),
          eq(programs.degreeLevel, filter.degreeLevel),
          inArray(countries.iso2, filter.countries),
        ),
      )
      .orderBy(asc(programs.name))
      .limit(200);
    return rows.map((r) => r.id);
  }
}
