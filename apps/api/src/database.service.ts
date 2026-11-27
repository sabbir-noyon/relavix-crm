import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { API_ENVIRONMENT, type ApiEnvironment } from './environment.js';
import { PrismaClient } from './generated/prisma/client.js';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly client: PrismaClient;

  constructor(@Inject(API_ENVIRONMENT) environment: ApiEnvironment) {
    const adapter = new PrismaPg({
      connectionString: environment.databaseUrl,
      connectionTimeoutMillis: 1000,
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
