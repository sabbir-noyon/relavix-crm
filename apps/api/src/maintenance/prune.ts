import 'reflect-metadata';
import { DatabaseService } from '../database.service.js';
import {
  pruneExpiredMetadata,
  readRetentionDatabaseUrl,
  readRetentionOptions,
} from './retention.js';

let database: DatabaseService | undefined;
try {
  const options = readRetentionOptions(process.argv.slice(2));
  const databaseUrl = readRetentionDatabaseUrl(
    process.env.RELAVIX_RETENTION_DATABASE_URL,
    options.databaseName,
  );
  // The command reads only the explicit retention connection, with no fallback
  // to a default application database or an implicitly loaded .env file.
  database = new DatabaseService({ databaseUrl });
  const result = await pruneExpiredMetadata(database.client, options);
  console.log(JSON.stringify(result));
} catch {
  console.error(
    'Retention did not finish. Check the target and permissions before retrying. Use RELAVIX_RETENTION_DATABASE_URL and --database=<name> [--batch-size=100] [--apply].',
  );
  process.exitCode = 1;
} finally {
  try {
    await database?.onModuleDestroy();
  } catch {
    console.error('Could not close the retention connection cleanly.');
    process.exitCode = 1;
  }
}
