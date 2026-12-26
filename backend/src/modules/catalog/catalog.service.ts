import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type CatalogCountry,
  type Conflict,
  type ConflictInput,
  type FactEntityType,
  type SourceRef,
  type VerificationQueue,
  type VerificationAction,
  type Country,
  type Deadline,
  type DeadlineInput,
  type LanguageRequirement,
  type LanguageRequirementInput,
  type Portal,
  type PortalInput,
  type ProgramDetail,
  type ProgramInput,
  type ProgramStatus,
  type ProgramSummary,
  type ProgramUpdate,
  type ReactivateProgramInput,
  type Requirement,
  type RequirementInput,
  type University,
  type UniversityInput,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import { isUniqueViolation } from '../../database/pg-errors.js';
import {
  deadlines,
  languageRequirements,
  requirements,
} from '../../database/schema/index.js';
import { AuditService } from '../audit/audit.service.js';
import {
  conflictKey,
  ConflictsService,
} from '../verification/conflicts.service.js';
import { VerificationLogsService } from '../verification/verification-logs.service.js';
import {
  fieldError,
  SourcesService,
  type Actor,
} from '../verification/sources.service.js';
import {
  toCountry,
  toDeadline,
  toDeadlineValues,
  toLanguageRequirement,
  toLanguageRequirementValues,
  toPortal,
  toPortalValues,
  toProgramDetail,
  toProgramSummary,
  toProgramValues,
  toRequirement,
  toRequirementValues,
  toUniversity,
} from './catalog.mapper.js';
import { CatalogRepository, type Tx } from './catalog.repository.js';

export type Page<T> = { data: T[]; nextCursor: string | null };
interface PageQuery {
  cursor?: string | undefined;
  limit: number;
}

const notFlagged = () =>
  new AppException(
    HttpStatus.CONFLICT,
    ERROR_CODES.CONFLICT,
    'Only a program that needs re-verification can be set active this way.',
  );

const notFound = (what: string) =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    `${what} not found`,
  );

const duplicate =
  (field: string, message: string) =>
  (error: unknown): never => {
    if (isUniqueViolation(error)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        message,
        [{ path: [field], message }],
      );
    }
    throw error;
  };

const FACT_TYPES = new Set<FactEntityType>([
  'application_portal',
  'program',
  'requirement',
  'language_requirement',
  'deadline',
]);
const isFactType = (t: string): t is FactEntityType =>
  FACT_TYPES.has(t as FactEntityType);

/** "program.updated" → "updated"; a program whose status becomes retired → "retired". */
function logAction(
  action: string,
  previous: unknown,
  row: object,
): VerificationAction {
  const verb = action.slice(action.lastIndexOf('.') + 1);
  if (verb === 'created' || verb === 'retired') return verb;
  const wasRetired =
    typeof previous === 'object' &&
    previous !== null &&
    'status' in previous &&
    previous.status === 'retired';
  const isRetired = 'status' in row && row.status === 'retired';
  return isRetired && !wasRetired ? 'retired' : 'updated';
}

/**
 * A fact's `source.hasConflict` reflects open conflicts on that fact (T6). The conflict is about
 * the fact, so the same source can be clean on one fact and conflicted on another.
 */
const flagged = <T extends { source: SourceRef }>(
  fact: T,
  hasConflict: boolean,
): T => ({
  ...fact,
  source: { ...fact.source, hasConflict },
});

/** Rows come back with one extra row when there's a next page. */
function paginate<R extends { id: string }, T>(
  rows: R[],
  limit: number,
  map: (row: R) => T,
): Page<T> {
  const page = rows.slice(0, limit);
  return {
    data: page.map(map),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

/**
 * Admin CRUD for the catalog (T5). Every fact cites a current source (checked through
 * SourcesService), every change writes an audit row, and nothing is deleted: programs and their
 * facts are retired so history and future match results keep pointing at real rows.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly repo: CatalogRepository,
    private readonly sources: SourcesService,
    private readonly audit: AuditService,
    private readonly logs: VerificationLogsService,
    private readonly conflicts: ConflictsService,
  ) {}

  // ─── Countries & portals ────────────────────────────────────────────────────

  async listCountries(): Promise<Country[]> {
    return (await this.repo.listCountries()).map(toCountry);
  }

  async listPortals(): Promise<Portal[]> {
    const rows = await this.repo.listPortals();
    const [refs, open] = await Promise.all([
      this.sources.refsByIds(rows.map((r) => r.sourceId)),
      this.conflicts.openKeys(
        rows.map((r) => ({ type: 'application_portal' as const, id: r.id })),
      ),
    ]);
    return rows.map((r) =>
      flagged(
        toPortal(r, refs),
        open.has(conflictKey('application_portal', r.id)),
      ),
    );
  }

  async createPortal(input: PortalInput, actor: Actor): Promise<Portal> {
    await this.sources.assertCitable(input.sourceId);
    const row = await this.created(
      'portal.created',
      'application_portal',
      actor,
      (tx) => this.repo.insertPortal(toPortalValues(input), tx),
    ).catch(duplicate('name', 'A portal with this name already exists'));
    return toPortal(row, await this.sources.refsByIds([row.sourceId]));
  }

  async updatePortal(
    id: string,
    input: PortalInput,
    actor: Actor,
  ): Promise<Portal> {
    await this.sources.assertCitable(input.sourceId);
    const row = await this.audited(
      'portal.updated',
      'application_portal',
      actor,
      (tx) => this.repo.updatePortal(id, toPortalValues(input), tx),
      () => ({}),
      (tx) => this.repo.findPortal(id, tx),
    ).catch(duplicate('name', 'A portal with this name already exists'));
    if (!row) throw notFound('Portal');
    return toPortal(row, await this.sources.refsByIds([row.sourceId]));
  }

  // ─── Universities ───────────────────────────────────────────────────────────

  async listUniversities(
    query: PageQuery & { country?: CatalogCountry | undefined },
  ): Promise<Page<University>> {
    const rows = await this.repo.listUniversities(query);
    return paginate(
      rows.map((r) => ({ ...r, id: r.university.id })),
      query.limit,
      toUniversity,
    );
  }

  async getUniversity(id: string): Promise<University> {
    const row = await this.repo.findUniversity(id);
    if (!row) throw notFound('University');
    return toUniversity(row);
  }

  async createUniversity(
    input: UniversityInput,
    actor: Actor,
  ): Promise<University> {
    const values = await this.universityValues(input);
    const row = await this.created(
      'university.created',
      'university',
      actor,
      (tx) => this.repo.insertUniversity(values, tx),
    ).catch(
      duplicate('name', 'This university already exists in that country'),
    );
    return this.getUniversity(row.id);
  }

  async updateUniversity(
    id: string,
    input: UniversityInput,
    actor: Actor,
  ): Promise<University> {
    const values = await this.universityValues(input);
    const row = await this.audited(
      'university.updated',
      'university',
      actor,
      (tx) => this.repo.updateUniversity(id, values, tx),
    ).catch(
      duplicate('name', 'This university already exists in that country'),
    );
    if (!row) throw notFound('University');
    return this.getUniversity(row.id);
  }

  private async universityValues(input: UniversityInput) {
    const country = await this.repo.findCountryByCode(input.countryCode);
    if (!country)
      throw fieldError('countryCode', 'That country isn’t in the catalog');
    const portalId = input.defaultPortalId ?? null;
    if (portalId) await this.assertPortal(portalId, 'defaultPortalId');
    return {
      countryId: country.id,
      name: input.name,
      city: input.city,
      websiteUrl: input.websiteUrl ?? null,
      defaultPortalId: portalId,
    };
  }

  // ─── Programs ───────────────────────────────────────────────────────────────

  async listPrograms(
    query: PageQuery & {
      country?: CatalogCountry | undefined;
      universityId?: string | undefined;
      status?: ProgramStatus | undefined;
    },
  ): Promise<Page<ProgramSummary>> {
    const rows = await this.repo.listPrograms(query);
    const [refs, open] = await Promise.all([
      this.sources.refsByIds(rows.map((r) => r.program.sourceId)),
      this.conflicts.openKeys(
        rows.map((r) => ({ type: 'program' as const, id: r.program.id })),
      ),
    ]);
    return paginate(
      rows.map((r) => ({ ...r, id: r.program.id })),
      query.limit,
      (r) =>
        flagged(
          toProgramSummary(r, refs),
          open.has(conflictKey('program', r.program.id)),
        ),
    );
  }

  async getProgram(id: string): Promise<ProgramDetail> {
    const [detail] = await this.getPrograms([id]);
    if (!detail) throw notFound('Program');
    return detail;
  }

  /**
   * Full details for several programs with a fixed number of queries (programs, three child
   * tables, sources, open conflicts) instead of six per program — `GET /matches` loads every
   * candidate this way. Unknown ids are left out; the order of `ids` is kept.
   */
  async getPrograms(ids: readonly string[]): Promise<ProgramDetail[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const [rows, reqs, langs, dates] = await Promise.all([
      this.repo.findPrograms(unique),
      this.repo.listRequirementsFor(unique),
      this.repo.listLanguageRequirementsFor(unique),
      this.repo.listDeadlinesFor(unique),
    ]);
    const [refs, open] = await Promise.all([
      this.sources.refsByIds([
        ...rows.map((r) => r.program.sourceId),
        ...reqs.map((r) => r.sourceId),
        ...langs.map((r) => r.sourceId),
        ...dates.map((r) => r.sourceId),
      ]),
      this.conflicts.openKeys([
        ...rows.map((r) => ({ type: 'program' as const, id: r.program.id })),
        ...reqs.map((r) => ({ type: 'requirement' as const, id: r.id })),
        ...langs.map((r) => ({
          type: 'language_requirement' as const,
          id: r.id,
        })),
        ...dates.map((r) => ({ type: 'deadline' as const, id: r.id })),
      ]),
    ]);
    const by = <T extends { programId: string }>(list: T[]) => {
      const map = new Map<string, T[]>();
      for (const item of list) {
        const bucket = map.get(item.programId);
        if (bucket) bucket.push(item);
        else map.set(item.programId, [item]);
      }
      return map;
    };
    const reqsBy = by(reqs);
    const langsBy = by(langs);
    const datesBy = by(dates);
    const rowsBy = new Map(rows.map((r) => [r.program.id, r]));

    return unique.flatMap((id) => {
      const row = rowsBy.get(id);
      if (!row) return [];
      const detail = toProgramDetail(
        row,
        {
          requirements: reqsBy.get(id) ?? [],
          languageRequirements: langsBy.get(id) ?? [],
          deadlines: datesBy.get(id) ?? [],
        },
        refs,
      );
      return [
        {
          ...flagged(detail, open.has(conflictKey('program', id))),
          requirements: detail.requirements.map((r) =>
            flagged(r, open.has(conflictKey('requirement', r.id))),
          ),
          languageRequirements: detail.languageRequirements.map((r) =>
            flagged(r, open.has(conflictKey('language_requirement', r.id))),
          ),
          deadlines: detail.deadlines.map((d) =>
            flagged(d, open.has(conflictKey('deadline', d.id))),
          ),
        },
      ];
    });
  }

  async createProgram(
    input: ProgramInput,
    actor: Actor,
  ): Promise<ProgramDetail> {
    await this.checkProgramRefs(input);
    const row = await this.created('program.created', 'program', actor, (tx) =>
      this.repo.insertProgram(toProgramValues(input), tx),
    );
    return this.getProgram(row.id);
  }

  async updateProgram(
    id: string,
    input: ProgramUpdate,
    actor: Actor,
  ): Promise<ProgramDetail> {
    await this.checkProgramRefs(input);
    const row = await this.audited(
      'program.updated',
      'program',
      actor,
      (tx) =>
        this.repo.updateProgram(id, toProgramValues(input, input.status), tx),
      (r) => ({ status: r.status }),
      (tx) => this.repo.findProgramRow(id, tx),
    );
    if (!row) throw notFound('Program');
    return this.getProgram(row.id);
  }

  /**
   * The admin re-checked every fact of a program the re-verification job flagged, and sets it active
   * again. Only from `needs_reverification` (an edit form handles every other status change), only
   * once every source the program cites is active and not stale again (the flag came from one of
   * them changing), and with a note that goes into the verification log beside the job's entry.
   */
  async reactivateProgram(
    id: string,
    input: ReactivateProgramInput,
    actor: Actor,
  ): Promise<ProgramDetail> {
    // Reads first, outside the transaction (other modules' services use their own connection; a
    // nested read inside a transaction deadlocks on PGlite, see GOTCHAS). The conditional update
    // below is what makes the change safe against a concurrent admin.
    const before = await this.repo.findProgramRow(id);
    if (!before) throw notFound('Program');
    if (before.status !== 'needs_reverification') throw notFlagged();

    // Every cited source must have been re-verified first: that is what "re-checked" means.
    const citedIds = await this.repo.sourceIdsCitedBy(id);
    const refs = await this.sources.refsByIds(citedIds);
    const blocking = citedIds
      .map((sid) => refs.get(sid))
      .filter(
        (ref): ref is SourceRef =>
          !!ref && (ref.status !== 'active' || ref.isStale),
      );
    if (blocking.length > 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        `Re-verify ${blocking.length === 1 ? 'this source' : 'these sources'} first: ${blocking
          .map((b) => b.title)
          .join(', ')}`,
        {
          sources: blocking.map((b) => ({
            id: b.id,
            title: b.title,
            status: b.status,
            isStale: b.isStale,
          })),
        },
      );
    }
    // Filed under the source whose change flagged the program (the job's last entry), so that
    // source's history shows the flag and its resolution together; the program's own source
    // when there is no such entry.
    const flaggedBy = (await this.logs.forEntity('program', id, 50)).find(
      (l) => l.actorType === 'job' && l.action === 'updated',
    );

    const row = await this.repo.transaction(async (tx) => {
      // Conditional: a second admin doing the same at the same moment gets the 409, not a second log.
      const after = await this.repo.setProgramStatusIf(
        id,
        'needs_reverification',
        'active',
        tx,
      );
      if (!after) throw notFlagged();
      await this.audit.record(
        {
          action: 'program.reactivated',
          actorUserId: actor.userId,
          entityType: 'program',
          entityId: id,
          metadata: { note: input.note, sourcesChecked: citedIds },
          ip: actor.meta.ip,
          requestId: actor.meta.requestId,
        },
        tx,
      );
      await this.logs.record(
        {
          sourceId: flaggedBy?.sourceId ?? after.sourceId,
          entityType: 'program',
          entityId: id,
          action: 'verified',
          previousValue: { status: before.status },
          newValue: { status: after.status },
          actor: { type: 'user', userId: actor.userId },
          note: input.note,
        },
        tx,
      );
      return after;
    });
    return this.getProgram(row.id);
  }

  private async checkProgramRefs(input: ProgramInput) {
    await this.sources.assertCitable(input.sourceId);
    if (!(await this.repo.findUniversity(input.universityId))) {
      throw fieldError('universityId', 'That university doesn’t exist');
    }
    if (input.portalId) await this.assertPortal(input.portalId, 'portalId');
  }

  private async assertPortal(id: string, field: string) {
    if (!(await this.repo.findPortal(id))) {
      throw fieldError(field, 'That portal doesn’t exist');
    }
  }

  // ─── Program facts ──────────────────────────────────────────────────────────

  async addRequirement(
    programId: string,
    input: RequirementInput,
    actor: Actor,
  ): Promise<Requirement> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.created(
      'requirement.created',
      'requirement',
      actor,
      (tx) =>
        this.repo.insertRequirement(programId, toRequirementValues(input), tx),
      { programId },
    );
    return toRequirement(row, await this.sources.refsByIds([row.sourceId]));
  }

  async updateRequirement(
    programId: string,
    id: string,
    input: RequirementInput,
    actor: Actor,
  ): Promise<Requirement> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.audited(
      'requirement.updated',
      'requirement',
      actor,
      (tx) =>
        this.repo.updateRequirement(
          programId,
          id,
          toRequirementValues(input),
          tx,
        ),
      () => ({ programId }),
      (tx) => this.repo.findChild(requirements, id, tx),
    );
    if (!row) throw notFound('Requirement');
    return toRequirement(row, await this.sources.refsByIds([row.sourceId]));
  }

  async addLanguageRequirement(
    programId: string,
    input: LanguageRequirementInput,
    actor: Actor,
  ): Promise<LanguageRequirement> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.created(
      'language_requirement.created',
      'language_requirement',
      actor,
      (tx) =>
        this.repo.insertLanguageRequirement(
          programId,
          toLanguageRequirementValues(input),
          tx,
        ),
      { programId },
    );
    return toLanguageRequirement(
      row,
      await this.sources.refsByIds([row.sourceId]),
    );
  }

  async updateLanguageRequirement(
    programId: string,
    id: string,
    input: LanguageRequirementInput,
    actor: Actor,
  ): Promise<LanguageRequirement> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.audited(
      'language_requirement.updated',
      'language_requirement',
      actor,
      (tx) =>
        this.repo.updateLanguageRequirement(
          programId,
          id,
          toLanguageRequirementValues(input),
          tx,
        ),
      () => ({ programId }),
      (tx) => this.repo.findChild(languageRequirements, id, tx),
    );
    if (!row) throw notFound('Language requirement');
    return toLanguageRequirement(
      row,
      await this.sources.refsByIds([row.sourceId]),
    );
  }

  async addDeadline(
    programId: string,
    input: DeadlineInput,
    actor: Actor,
  ): Promise<Deadline> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.created(
      'deadline.created',
      'deadline',
      actor,
      (tx) => this.repo.insertDeadline(programId, toDeadlineValues(input), tx),
      { programId },
    );
    return toDeadline(row, await this.sources.refsByIds([row.sourceId]));
  }

  async updateDeadline(
    programId: string,
    id: string,
    input: DeadlineInput,
    actor: Actor,
  ): Promise<Deadline> {
    await this.checkFact(programId, input.sourceId);
    const row = await this.audited(
      'deadline.updated',
      'deadline',
      actor,
      (tx) =>
        this.repo.updateDeadline(programId, id, toDeadlineValues(input), tx),
      () => ({ programId }),
      (tx) => this.repo.findChild(deadlines, id, tx),
    );
    if (!row) throw notFound('Deadline');
    return toDeadline(row, await this.sources.refsByIds([row.sourceId]));
  }

  /** Retires a requirement, language requirement or deadline. It stays in the DB for history. */
  async retireFact(
    kind: 'requirement' | 'language_requirement' | 'deadline',
    programId: string,
    id: string,
    actor: Actor,
  ): Promise<void> {
    const table = {
      requirement: requirements,
      language_requirement: languageRequirements,
      deadline: deadlines,
    }[kind];
    const retired = await this.audited(
      `${kind}.retired`,
      kind,
      actor,
      (tx) => this.repo.retireChild(table, programId, id, tx),
      () => ({ programId }),
      (tx) => this.repo.findChild(table, id, tx),
    );
    if (!retired) throw notFound('That item');
  }

  private async checkFact(programId: string, sourceId: string) {
    if (!(await this.repo.findProgram(programId))) throw notFound('Program');
    await this.sources.assertCitable(sourceId);
  }

  // ─── Student reads (T7) ─────────────────────────────────────────────────────

  /** Full details of the active programs a student could apply to. */
  async activePrograms(filter: {
    degreeLevel: ProgramDetail['degreeLevel'];
    countries: string[];
  }): Promise<ProgramDetail[]> {
    return this.getPrograms(await this.repo.activeProgramIds(filter));
  }

  // ─── Verification (T6) ──────────────────────────────────────────────────────

  /** Flags two sources disagreeing about a fact. The fact itself is not changed. */
  async flagConflict(input: ConflictInput, actor: Actor): Promise<Conflict> {
    const programId = await this.programOfFact(
      input.entityType,
      input.entityId,
    );
    return this.conflicts.flag(input, programId, actor);
  }

  /** The program a fact belongs to (null for portals); 404 when the fact doesn't exist. */
  private async programOfFact(
    type: ConflictInput['entityType'],
    id: string,
  ): Promise<string | null> {
    switch (type) {
      case 'application_portal':
        if (!(await this.repo.findPortal(id))) throw notFound('Portal');
        return null;
      case 'program':
        if (!(await this.repo.findProgramRow(id))) throw notFound('Program');
        return id;
      default: {
        const table = {
          requirement: requirements,
          language_requirement: languageRequirements,
          deadline: deadlines,
        }[type];
        const row = await this.repo.findChild(table, id);
        if (!row || row.retiredAt) throw notFound('That item');
        return row.programId;
      }
    }
  }

  async verificationQueue(): Promise<VerificationQueue> {
    const [sources, conflicts] = await Promise.all([
      this.sources.needingAttention(),
      this.conflicts.list({ status: 'open' }),
    ]);
    return { ...sources, conflicts };
  }

  /**
   * Called by the re-verification job when a source's page changed: every active program citing it
   * (directly or through a requirement or deadline) becomes "needs re-verification". Facts are not
   * edited; an admin re-checks them, then sets the program active again.
   */
  async flagSourceChanged(sourceId: string): Promise<number> {
    const ids = await this.repo.activeProgramIdsCiting(sourceId);
    for (const id of ids) {
      await this.repo.transaction(async (tx) => {
        const before = await this.repo.findProgramRow(id, tx);
        if (before?.status !== 'active') return;
        const after = await this.repo.setProgramStatus(
          id,
          'needs_reverification',
          tx,
        );
        await this.logs.record(
          {
            sourceId,
            entityType: 'program',
            entityId: id,
            action: 'updated',
            previousValue: { status: before.status },
            newValue: { status: after?.status },
            actor: { type: 'job' },
            note: 'A source this program cites changed. Re-check its facts.',
          },
          tx,
        );
      });
    }
    return ids.length;
  }

  /**
   * Runs a write, its audit row and — for fact-bearing records — its verification log entry in one
   * transaction. `before` loads the previous version for the log. Undefined when nothing matched.
   */
  private audited<R extends { id: string }>(
    action: string,
    entityType: string,
    actor: Actor,
    write: (tx: Tx) => Promise<R | undefined>,
    metadata: (row: R) => Record<string, unknown> = () => ({}),
    before?: (tx: Tx) => Promise<unknown>,
  ): Promise<R | undefined> {
    return this.repo.transaction(async (tx) => {
      const previous = before ? await before(tx) : undefined;
      const row = await write(tx);
      if (!row) return undefined;
      await this.audit.record(
        {
          action,
          actorUserId: actor.userId,
          entityType,
          entityId: row.id,
          metadata: metadata(row),
          ip: actor.meta.ip,
          requestId: actor.meta.requestId,
        },
        tx,
      );
      if (
        isFactType(entityType) &&
        'sourceId' in row &&
        typeof row.sourceId === 'string'
      ) {
        await this.logs.record(
          {
            sourceId: row.sourceId,
            entityType,
            entityId: row.id,
            action: logAction(action, previous, row),
            previousValue: previous,
            newValue: row,
            actor: { type: 'user', userId: actor.userId },
          },
          tx,
        );
      }
      return row;
    });
  }

  /** `audited` for inserts, which always return a row. */
  private async created<R extends { id: string }>(
    action: string,
    entityType: string,
    actor: Actor,
    write: (tx: Tx) => Promise<R>,
    metadata: Record<string, unknown> = {},
  ): Promise<R> {
    const row = await this.audited(
      action,
      entityType,
      actor,
      write,
      () => metadata,
    );
    if (!row) throw new Error(`${action}: insert returned no row`);
    return row;
  }
}
