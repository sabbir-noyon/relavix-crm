import { Prisma } from '../generated/prisma/client.js';

const DEFAULT_BATCH_SIZE = 100;
const MAX_BATCH_SIZE = 500;
const EXTERNAL_USAGE_RETENTION_DAYS = 30;

export interface RetentionOptions {
  databaseName: string;
  apply: boolean;
  batchSize: number;
}

export function readRetentionOptions(args: string[]): RetentionOptions {
  let databaseName: string | undefined;
  let batchSize: number | undefined;
  let apply = false;
  for (const argument of args) {
    const [flag, value, extra] = argument.split('=');
    if (
      flag === '--database' &&
      value &&
      extra === undefined &&
      !databaseName
    ) {
      databaseName = value;
    } else if (
      flag === '--batch-size' &&
      value &&
      extra === undefined &&
      batchSize === undefined &&
      /^\d{1,3}$/.test(value)
    ) {
      batchSize = Number(value);
    } else if (argument === '--apply' && !apply) {
      apply = true;
    } else {
      throw new Error('Use --database=<name> [--batch-size=100] [--apply].');
    }
  }
  if (!databaseName || !/^[a-zA-Z0-9_-]{1,63}$/.test(databaseName)) {
    throw new Error('Set --database to the exact CRM database name.');
  }
  const limit = batchSize ?? DEFAULT_BATCH_SIZE;
  if (limit < 1 || limit > MAX_BATCH_SIZE) {
    throw new Error('Batch size must be between 1 and 500.');
  }
  return { databaseName, apply, batchSize: limit };
}

export function readRetentionDatabaseUrl(
  value: string | undefined,
  expectedName: string,
): string {
  const url = value && URL.parse(value);
  if (
    !value ||
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.pathname !== `/${expectedName}`
  ) {
    throw new Error(
      'Set RELAVIX_RETENTION_DATABASE_URL to the confirmed PostgreSQL target.',
    );
  }
  return value;
}

type QueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

const draftRows = {
  table: Prisma.sql`copilot_drafts`,
  key: Prisma.sql`id`,
  where: Prisma.sql`target.expires_at <= CURRENT_TIMESTAMP`,
  order: Prisma.sql`target.expires_at, target.id`,
};

const sessionRows = {
  table: Prisma.sql`auth_sessions`,
  key: Prisma.sql`id`,
  // Defer sessions with remaining drafts so this command never starts a
  // potentially unbounded cascade. Drafts keep their own expiry window.
  where: Prisma.sql`
    target.expires_at <= CURRENT_TIMESTAMP
    AND NOT EXISTS (
      SELECT 1 FROM copilot_drafts draft WHERE draft.session_id = target.id
    )
  `,
  order: Prisma.sql`target.expires_at, target.id`,
};

const usageRows = {
  table: Prisma.sql`copilot_external_usage`,
  key: Prisma.sql`day`,
  where: Prisma.sql`
    target.day < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - ${EXTERNAL_USAGE_RETENTION_DAYS}::int
  `,
  order: Prisma.sql`target.day`,
};

async function pruneBatch(
  db: QueryClient,
  rows: typeof draftRows,
  { apply, batchSize }: RetentionOptions,
): Promise<number> {
  const { table, key, where, order } = rows;
  const candidates = Prisma.sql`
    SELECT target.${key} FROM ${table} target
    WHERE ${where}
    ORDER BY ${order}
    LIMIT ${batchSize}
  `;
  const statement = apply
    ? Prisma.sql`
        WITH candidates AS (${candidates} FOR UPDATE OF target SKIP LOCKED),
        deleted AS (
          DELETE FROM ${table} target USING candidates
          WHERE target.${key} = candidates.${key}
          RETURNING 1
        )
        SELECT count(*)::int AS count FROM deleted
      `
    : Prisma.sql`
        SELECT count(*)::int AS count FROM (${candidates}) candidates
      `;
  const [result] = await db.$queryRaw<{ count: number }[]>(statement);
  if (!result) throw new Error('Unable to read the retention batch result.');
  return result.count;
}

export async function pruneExpiredMetadata(
  db: QueryClient,
  options: RetentionOptions,
) {
  const [target] = await db.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (target?.name !== options.databaseName) {
    throw new Error('The connected database does not match --database.');
  }
  // Each statement is atomic. The CLI runs one pass and can safely be retried
  // after a failure or interruption between independently bounded categories.
  const drafts = await pruneBatch(db, draftRows, options);
  const sessions = await pruneBatch(db, sessionRows, options);
  const externalUsageDays = await pruneBatch(db, usageRows, options);
  return {
    database: options.databaseName,
    mode: options.apply ? 'applied' : 'preview',
    batchSize: options.batchSize,
    drafts,
    sessions,
    externalUsageDays,
  };
}
