import { Global, Module, type DynamicModule } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import { API_ENVIRONMENT, type ApiEnvironment } from './environment.js';

@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {
  static configure(environment: ApiEnvironment): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: API_ENVIRONMENT, useValue: environment }],
      exports: [API_ENVIRONMENT],
    };
  }
}
