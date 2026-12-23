import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { API_ENVIRONMENT, type ApiEnvironment } from './environment.js';
import { PrismaClient } from './generated/prisma/client.js';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(
    @Inject(API_ENVIRONMENT)
    environment: Pick<
      ApiEnvironment,
      'databaseUrl' | 'databaseConnectTimeoutMs'
    >,
  ) {
    const connection = new URL(environment.databaseUrl);
    const options = connection.searchParams.get('options');
    // The adapter expects timestamp parameters and results in UTC.
    connection.searchParams.set(
      'options',
      options ? `${options} -c TimeZone=UTC` : '-c TimeZone=UTC',
    );
    const adapter = new PrismaPg({
      connectionString: connection.toString(),
      connectionTimeoutMillis: environment.databaseConnectTimeoutMs ?? 1000,
      query_timeout: 2000,
    });
    this.client = new PrismaClient({ adapter });
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
