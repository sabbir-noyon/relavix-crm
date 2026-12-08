import {
  ConflictException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { SessionContext } from '../auth/session.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { relatedFields } from '../work/work-input.js';
import { requireWorkRelations } from '../work/work-relations.js';
import { WorkService } from '../work/work.service.js';
import { CopilotAdmission } from './copilot-admission.js';
import type { CopilotConfiguration } from './copilot-config.js';
import type {
  readApprovalRequest,
  readProcessRequest,
} from './copilot-input.js';
import { createOpenAiProvider } from './copilot-openai.js';
import {
  CopilotProviderError,
  disabledProvider,
  MAX_NOTE_LENGTH,
  mockProvider,
  readProviderOutput,
  type CopilotProvider,
} from './copilot-provider.js';
import { rulesProvider } from './copilot-rules.js';

export const COPILOT_CONFIGURATION = Symbol('COPILOT_CONFIGURATION');
const DRAFT_LIFETIME_MS = 30 * 60_000;

type Created = { kind: 'tasks' | 'notes'; id: string };

async function requireSessionRevision(
  db: Prisma.TransactionClient,
  auth: SessionContext,
) {
  // Keep revocation and workspace changes ordered with the short database write.
  const [session] = await db.$queryRaw<{ revision: string }[]>`
    SELECT scope_revision AS revision FROM auth_sessions
    WHERE id = ${auth.sessionId}::uuid AND user_id = ${auth.userId}::uuid
      AND expires_at > clock_timestamp()
    FOR SHARE
  `;
  if (!session) throw new UnauthorizedException('Sign in to continue.');
  if (session.revision !== auth.scopeRevision)
    throw new ConflictException(
      'The workspace changed. Start a new Copilot review.',
    );
  return session.revision;
}

async function requireDraft(
  db: Prisma.TransactionClient,
  organizationId: string,
  membershipId: string,
  id: string,
  auth: SessionContext,
) {
  const scopeRevision = await requireSessionRevision(db, auth);
  const draft = await db.copilotDraft.findUnique({
    where: {
      organizationId_id: { organizationId, id },
      membershipId,
      sessionId: auth.sessionId,
      scopeRevision,
      expiresAt: { gt: new Date() },
    },
  });
  if (!draft)
    throw new NotFoundException('This Copilot review is no longer available.');
  return draft;
}

async function reserveExternalRequest(
  db: Prisma.TransactionClient,
  dailyRequests: number,
) {
  const [reservation] = await db.$queryRaw<{ requests: number }[]>`
    INSERT INTO copilot_external_usage (day, requests)
    VALUES ((clock_timestamp() AT TIME ZONE 'UTC')::date, 1)
    ON CONFLICT (day) DO UPDATE SET requests = copilot_external_usage.requests + 1
    WHERE copilot_external_usage.requests < ${dailyRequests}
    RETURNING requests
  `;
  if (!reservation) {
    throw new HttpException(
      'The external processing limit for today was reached.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  await db.$executeRaw`
    DELETE FROM copilot_external_usage
    WHERE day < (clock_timestamp() AT TIME ZONE 'UTC')::date - 30
  `;
}

function safeFailure(error: unknown) {
  return error instanceof CopilotProviderError
    ? error
    : new CopilotProviderError('unavailable');
}

function processingError(error: CopilotProviderError) {
  if (error.code === 'timeout')
    return new GatewayTimeoutException('Copilot processing timed out.');
  if (error.code === 'rate_limited') {
    return new HttpException(
      'The provider is busy. Try again later.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (
    error.code === 'refused' ||
    error.code === 'incomplete' ||
    error.code === 'malformed'
  ) {
    return new HttpException(
      'The provider could not return a usable review. Edit the meeting notes and try again.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  if (error.code === 'cancelled')
    return new ConflictException('Processing was cancelled.');
  return new ServiceUnavailableException(
    'Copilot processing is temporarily unavailable.',
  );
}

@Injectable()
export class CopilotService {
  private readonly provider: CopilotProvider;
  private readonly admission = new CopilotAdmission();

  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
    @Inject(WorkService) private readonly work: WorkService,
    @Inject(COPILOT_CONFIGURATION)
    private readonly configuration: CopilotConfiguration,
  ) {
    const { kind, openai } = configuration;
    this.provider =
      kind === 'rules'
        ? rulesProvider
        : kind === 'mock'
          ? mockProvider
          : kind === 'openai' && openai
            ? createOpenAiProvider(openai)
            : disabledProvider;
  }

  status(organizationId: string, auth: SessionContext) {
    return this.access.read(organizationId, auth.userId, async () => ({
      provider: this.configuration.kind,
      available: this.provider.kind !== 'disabled',
      maxInputLength: MAX_NOTE_LENGTH,
    }));
  }

  async process(
    organizationId: string,
    auth: SessionContext,
    input: ReturnType<typeof readProcessRequest>,
    signal: AbortSignal,
  ) {
    const links = input.relation
      ? { [input.relation.field]: input.relation.id }
      : {};
    await this.access.read(organizationId, auth.userId, (db) =>
      requireWorkRelations(db, organizationId, links),
    );
    if (this.provider.kind === 'disabled') {
      throw new ServiceUnavailableException(
        'Copilot processing is disabled or unavailable.',
      );
    }

    const release = this.admission.reserve(auth.userId, organizationId);
    try {
      const id = await this.access.mutate(
        organizationId,
        auth.userId,
        async (db, member) => {
          const scopeRevision = await requireSessionRevision(db, auth);
          await requireWorkRelations(db, organizationId, links);
          if (signal.aborted)
            throw new ConflictException('Processing was cancelled.');
          await db.$executeRaw`
          DELETE FROM copilot_drafts
          WHERE id IN (
            SELECT id FROM copilot_drafts
            WHERE organization_id = ${organizationId}::uuid AND expires_at <= clock_timestamp()
            ORDER BY expires_at, id LIMIT 100
          )
        `;
          if (this.configuration.openai) {
            await reserveExternalRequest(
              db,
              this.configuration.openai.dailyRequests,
            );
          }
          const draft = await db.copilotDraft.create({
            data: {
              organizationId,
              membershipId: member.id,
              sessionId: auth.sessionId,
              scopeRevision,
              relatedField: input.relation?.field ?? null,
              relatedId: input.relation?.id ?? null,
              provider: this.provider.kind,
              expiresAt: new Date(Date.now() + DRAFT_LIFETIME_MS),
            },
            select: { id: true },
          });
          return draft.id;
        },
      );

      const result = await this.generate(
        organizationId,
        auth,
        id,
        input.note,
        signal,
      );
      await this.access.mutate(
        organizationId,
        auth.userId,
        async (db, member) => {
          await requireDraft(db, organizationId, member.id, id, auth);
          await requireWorkRelations(db, organizationId, links);
          if (signal.aborted)
            throw new ConflictException('Processing was cancelled.');
          await db.copilotDraft.update({
            where: { organizationId_id: { organizationId, id } },
            data: {
              status: 'READY',
              taskCount: result.output.tasks.length,
              hasSummary: Boolean(result.output.summary.trim()),
              inputTokens: result.usage?.inputTokens ?? null,
              outputTokens: result.usage?.outputTokens ?? null,
            },
          });
        },
      );
      return { draftId: id, ...result.output };
    } finally {
      release();
    }
  }

  private async generate(
    organizationId: string,
    auth: SessionContext,
    id: string,
    note: string,
    signal: AbortSignal,
  ) {
    try {
      const response = await this.provider.process(note, signal);
      const output = readProviderOutput(
        response.output,
        note,
        this.provider.kind,
      );
      return { output, usage: response.usage };
    } catch (error) {
      const failure = safeFailure(error);
      await this.access.mutate(
        organizationId,
        auth.userId,
        async (db, member) => {
          await requireDraft(db, organizationId, member.id, id, auth);
          await db.copilotDraft.update({
            where: { organizationId_id: { organizationId, id } },
            data: { status: 'FAILED', failureCode: failure.code },
          });
        },
      );
      throw processingError(failure);
    }
  }

  approve(
    organizationId: string,
    auth: SessionContext,
    id: string,
    input: ReturnType<typeof readApprovalRequest>,
  ) {
    return this.access.mutate(
      organizationId,
      auth.userId,
      async (db, member) => {
        const draft = await requireDraft(
          db,
          organizationId,
          member.id,
          id,
          auth,
        );
        if (
          draft.status === 'APPLIED' &&
          draft.approvalKey === input.approvalKey
        ) {
          return { created: draft.receipt };
        }
        if (draft.status !== 'READY')
          throw new ConflictException(
            'This review is already closed or still processing.',
          );
        if (
          input.tasks.some(({ index }) => index >= draft.taskCount) ||
          (input.note && !draft.hasSummary)
        ) {
          throw new ConflictException(
            'The selected suggestions are unavailable in this review.',
          );
        }
        const relatedField = relatedFields.find(
          (field) => field === draft.relatedField,
        );
        const links =
          relatedField && draft.relatedId
            ? { [relatedField]: draft.relatedId }
            : {};
        const created: Created[] = [];
        for (const task of input.tasks) {
          const saved = await this.work.createInTransaction(
            db,
            organizationId,
            auth.userId,
            member,
            {
              kind: 'tasks',
              fields: { ...task.fields, ...links },
            },
          );
          created.push({ kind: 'tasks', id: saved.id });
        }
        if (input.note) {
          const saved = await this.work.createInTransaction(
            db,
            organizationId,
            auth.userId,
            member,
            {
              kind: 'notes',
              fields: { ...input.note, ...links },
            },
          );
          created.push({ kind: 'notes', id: saved.id });
        }
        await db.copilotDraft.update({
          where: { organizationId_id: { organizationId, id } },
          data: {
            status: 'APPLIED',
            approvalKey: input.approvalKey,
            receipt: created,
          },
        });
        return { created };
      },
    );
  }

  dismiss(organizationId: string, auth: SessionContext, id: string) {
    return this.access.mutate(
      organizationId,
      auth.userId,
      async (db, member) => {
        const draft = await requireDraft(
          db,
          organizationId,
          member.id,
          id,
          auth,
        );
        if (draft.status === 'DISMISSED') return;
        if (draft.status !== 'READY')
          throw new ConflictException('This review cannot be dismissed.');
        await db.copilotDraft.update({
          where: { organizationId_id: { organizationId, id } },
          data: { status: 'DISMISSED' },
        });
      },
    );
  }
}
