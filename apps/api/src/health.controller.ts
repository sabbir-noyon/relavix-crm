import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatabaseService } from './database.service.js';

const live = { status: 'ok' } as const;
const ready = { status: 'ok', database: 'up' } as const;
const unavailable = { status: 'unavailable', database: 'down' } as const;

@ApiTags('Service health')
@Controller()
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  @Get('health')
  @ApiOkResponse({
    description: 'The API is running.',
    schema: { example: live },
  })
  health() {
    return live;
  }

  @Get('ready')
  @ApiOkResponse({
    description: 'The API can query PostgreSQL.',
    schema: { example: ready },
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL is unavailable.',
    schema: { example: unavailable },
  })
  async readiness() {
    try {
      await this.database.ping();
    } catch {
      throw new ServiceUnavailableException(unavailable);
    }

    return ready;
  }
}
