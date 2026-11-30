import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { OrganizationAccess } from '../organizations/organization-access.js';

export const stageSummary = {
  id: true,
  name: true,
  position: true,
  kind: true,
} as const;
const pipelineSelect = {
  id: true,
  name: true,
  stages: { orderBy: { position: 'asc' }, select: stageSummary },
} satisfies Prisma.PipelineSelect;

const defaultStages = [
  { name: 'Prospecting', kind: 'OPEN', position: 1 },
  { name: 'Qualified', kind: 'OPEN', position: 2 },
  { name: 'Proposal', kind: 'OPEN', position: 3 },
  { name: 'Won', kind: 'WON', position: 4 },
  { name: 'Lost', kind: 'LOST', position: 5 },
] satisfies Prisma.PipelineStageCreateWithoutPipelineInput[];

function findPipeline(db: Prisma.TransactionClient, organizationId: string) {
  return db.pipeline.findUnique({
    where: { organizationId },
    select: pipelineSelect,
  });
}

@Injectable()
export class PipelineService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  async get(organizationId: string, actorId: string) {
    const existing = await this.access.read(organizationId, actorId, (db) =>
      findPipeline(db, organizationId),
    );
    if (existing) return existing;

    return this.access.mutate(organizationId, actorId, async (db) => {
      const initialized = await findPipeline(db, organizationId);
      return (
        initialized ??
        db.pipeline.create({
          data: {
            organizationId,
            name: 'Sales pipeline',
            stages: { create: defaultStages },
          },
          select: pipelineSelect,
        })
      );
    });
  }
}
