import type { ExecutionContext } from '@nestjs/common';
import {
  Body,
  Controller,
  createParamDecorator,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import {
  readArchiveVersion,
  readRestoreVersion,
} from '../sales/sales-input.js';
import {
  readNoteCreate,
  readNotePatch,
  readTaskCreate,
  readTaskPatch,
  readWorkId,
  readWorkQuery,
} from './work-input.js';
import {
  ApiWorkArchive,
  ApiWorkList,
  ApiWorkRecord,
  ApiWorkRestore,
  ApiWorkWrite,
} from './work-openapi.js';
import { WorkService } from './work.service.js';

const ActorId = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth.userId,
);

function readOrganizationId(id: string) {
  return readWorkId(id, 'Organization ID');
}

function readScope(organizationId: string, id: string) {
  return {
    organizationId: readOrganizationId(organizationId),
    id: readWorkId(id, 'Record ID'),
  };
}

@ApiTags('Tasks and notes')
@ApiParam({
  name: 'organizationId',
  schema: { type: 'string', format: 'uuid' },
})
@Controller('organizations/:organizationId')
@UseGuards(SessionGuard)
export class WorkController {
  constructor(@Inject(WorkService) private readonly work: WorkService) {}

  @Get('tasks')
  @Header('Cache-Control', 'no-store')
  @ApiWorkList('tasks')
  listTasks(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    return this.work.list(
      'tasks',
      readOrganizationId(organizationId),
      actorId,
      readWorkQuery('tasks', query),
    );
  }

  @Post('tasks')
  @ApiWorkWrite('tasks', 'create')
  createTask(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.create(readOrganizationId(organizationId), actorId, {
      kind: 'tasks',
      fields: readTaskCreate(body),
    });
  }

  @Get('tasks/:id')
  @Header('Cache-Control', 'no-store')
  @ApiWorkRecord('tasks')
  getTask(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.work.get('tasks', readScope(organizationId, id), actorId);
  }

  @Patch('tasks/:id')
  @ApiWorkWrite('tasks', 'update')
  updateTask(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.update(readScope(organizationId, id), actorId, {
      kind: 'tasks',
      ...readTaskPatch(body),
    });
  }

  @Delete('tasks/:id')
  @HttpCode(204)
  @ApiWorkArchive()
  async archiveTask(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    await this.work.setArchived(
      'tasks',
      readScope(organizationId, id),
      actorId,
      readArchiveVersion(query),
      true,
    );
  }

  @Post('tasks/:id/restore')
  @HttpCode(200)
  @ApiWorkRestore('tasks')
  restoreTask(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.setArchived(
      'tasks',
      readScope(organizationId, id),
      actorId,
      readRestoreVersion(body),
      false,
    );
  }

  @Get('notes')
  @Header('Cache-Control', 'no-store')
  @ApiWorkList('notes')
  listNotes(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    return this.work.list(
      'notes',
      readOrganizationId(organizationId),
      actorId,
      readWorkQuery('notes', query),
    );
  }

  @Post('notes')
  @ApiWorkWrite('notes', 'create')
  createNote(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.create(readOrganizationId(organizationId), actorId, {
      kind: 'notes',
      fields: readNoteCreate(body),
    });
  }

  @Get('notes/:id')
  @Header('Cache-Control', 'no-store')
  @ApiWorkRecord('notes')
  getNote(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.work.get('notes', readScope(organizationId, id), actorId);
  }

  @Patch('notes/:id')
  @ApiWorkWrite('notes', 'update')
  updateNote(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.update(readScope(organizationId, id), actorId, {
      kind: 'notes',
      ...readNotePatch(body),
    });
  }

  @Delete('notes/:id')
  @HttpCode(204)
  @ApiWorkArchive()
  async archiveNote(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    await this.work.setArchived(
      'notes',
      readScope(organizationId, id),
      actorId,
      readArchiveVersion(query),
      true,
    );
  }

  @Post('notes/:id/restore')
  @HttpCode(200)
  @ApiWorkRestore('notes')
  restoreNote(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.work.setArchived(
      'notes',
      readScope(organizationId, id),
      actorId,
      readRestoreVersion(body),
      false,
    );
  }
}
