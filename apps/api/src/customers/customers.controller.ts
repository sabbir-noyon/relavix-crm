import type { ExecutionContext } from '@nestjs/common';
import {
  Body,
  Controller,
  createParamDecorator,
  Delete,
  Get,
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
  readCustomerId,
  readCustomerInput,
  readCustomerQuery,
} from './customer-input.js';
import {
  ApiCustomerArchive,
  ApiCustomerAssignees,
  ApiCustomerList,
  ApiCustomerRecord,
  ApiCustomerWrite,
} from './customer-openapi.js';
import { CustomersService } from './customers.service.js';

const ActorId = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth.userId,
);

function readOrganizationId(id: string) {
  return readCustomerId(id, 'Organization ID');
}

function readScope(organizationId: string, id: string) {
  return {
    organizationId: readOrganizationId(organizationId),
    id: readCustomerId(id, 'Record ID'),
  };
}

@ApiTags('Customer records')
@ApiParam({
  name: 'organizationId',
  schema: { type: 'string', format: 'uuid' },
})
@Controller('organizations/:organizationId')
@UseGuards(SessionGuard)
export class CustomersController {
  constructor(
    @Inject(CustomersService) private readonly customers: CustomersService,
  ) {}

  @Get('customer-assignees')
  @ApiCustomerAssignees()
  assignees(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.assignees(
      readOrganizationId(organizationId),
      actorId,
    );
  }

  @Get('companies')
  @ApiCustomerList('companies')
  listCompanies(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    return this.customers.list(
      'companies',
      readOrganizationId(organizationId),
      actorId,
      readCustomerQuery('companies', query),
    );
  }

  @Post('companies')
  @ApiCustomerWrite('companies', 'create')
  createCompany(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.create(
      'companies',
      readOrganizationId(organizationId),
      actorId,
      readCustomerInput('companies', body, 'create'),
    );
  }

  @Get('companies/:id')
  @ApiCustomerRecord('companies')
  getCompany(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.get(
      'companies',
      readScope(organizationId, id),
      actorId,
    );
  }

  @Patch('companies/:id')
  @ApiCustomerWrite('companies', 'update')
  updateCompany(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.update(
      'companies',
      readScope(organizationId, id),
      actorId,
      readCustomerInput('companies', body, 'update'),
    );
  }

  @Delete('companies/:id')
  @HttpCode(204)
  @ApiCustomerArchive()
  async archiveCompany(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    await this.customers.setArchived(
      'companies',
      readScope(organizationId, id),
      actorId,
      true,
    );
  }

  @Post('companies/:id/restore')
  @HttpCode(200)
  @ApiCustomerRecord('companies')
  restoreCompany(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.setArchived(
      'companies',
      readScope(organizationId, id),
      actorId,
      false,
    );
  }

  @Get('contacts')
  @ApiCustomerList('contacts')
  listContacts(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    return this.customers.list(
      'contacts',
      readOrganizationId(organizationId),
      actorId,
      readCustomerQuery('contacts', query),
    );
  }

  @Post('contacts')
  @ApiCustomerWrite('contacts', 'create')
  createContact(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.create(
      'contacts',
      readOrganizationId(organizationId),
      actorId,
      readCustomerInput('contacts', body, 'create'),
    );
  }

  @Get('contacts/:id')
  @ApiCustomerRecord('contacts')
  getContact(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.get(
      'contacts',
      readScope(organizationId, id),
      actorId,
    );
  }

  @Patch('contacts/:id')
  @ApiCustomerWrite('contacts', 'update')
  updateContact(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.update(
      'contacts',
      readScope(organizationId, id),
      actorId,
      readCustomerInput('contacts', body, 'update'),
    );
  }

  @Delete('contacts/:id')
  @HttpCode(204)
  @ApiCustomerArchive()
  async archiveContact(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    await this.customers.setArchived(
      'contacts',
      readScope(organizationId, id),
      actorId,
      true,
    );
  }

  @Post('contacts/:id/restore')
  @HttpCode(200)
  @ApiCustomerRecord('contacts')
  restoreContact(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.setArchived(
      'contacts',
      readScope(organizationId, id),
      actorId,
      false,
    );
  }

  @Get('leads')
  @ApiCustomerList('leads')
  listLeads(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Query() query: unknown,
  ) {
    return this.customers.list(
      'leads',
      readOrganizationId(organizationId),
      actorId,
      readCustomerQuery('leads', query),
    );
  }

  @Post('leads')
  @ApiCustomerWrite('leads', 'create')
  createLead(
    @Param('organizationId') organizationId: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.create(
      'leads',
      readOrganizationId(organizationId),
      actorId,
      readCustomerInput('leads', body, 'create'),
    );
  }

  @Get('leads/:id')
  @ApiCustomerRecord('leads')
  getLead(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.get('leads', readScope(organizationId, id), actorId);
  }

  @Patch('leads/:id')
  @ApiCustomerWrite('leads', 'update')
  updateLead(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
    @Body() body: unknown,
  ) {
    return this.customers.update(
      'leads',
      readScope(organizationId, id),
      actorId,
      readCustomerInput('leads', body, 'update'),
    );
  }

  @Delete('leads/:id')
  @HttpCode(204)
  @ApiCustomerArchive()
  async archiveLead(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    await this.customers.setArchived(
      'leads',
      readScope(organizationId, id),
      actorId,
      true,
    );
  }

  @Post('leads/:id/restore')
  @HttpCode(200)
  @ApiCustomerRecord('leads')
  restoreLead(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @ActorId() actorId: string,
  ) {
    return this.customers.setArchived(
      'leads',
      readScope(organizationId, id),
      actorId,
      false,
    );
  }
}
