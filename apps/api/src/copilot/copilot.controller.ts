import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { ServerResponse } from 'node:http';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import { readWorkId, taskPriorities } from '../work/work-input.js';
import { readApprovalRequest, readProcessRequest } from './copilot-input.js';
import { CopilotService } from './copilot.service.js';

const uuid = { type: 'string', format: 'uuid' };
const assignee = { ...uuid, nullable: true };

@ApiTags('Copilot')
@ApiParam({ name: 'organizationId', schema: uuid })
@Controller('organizations/:organizationId/copilot')
@UseGuards(SessionGuard)
export class CopilotController {
  constructor(
    @Inject(CopilotService) private readonly copilot: CopilotService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read the configured processing mode and availability.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Provider category, availability and maximum meeting-note length.',
  })
  status(
    @Param('organizationId') organizationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.copilot.status(
      readWorkId(organizationId, 'Organization ID'),
      request.auth,
    );
  }

  @Post('process')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Process notes for review without saving any CRM record.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['note'],
      properties: {
        note: { type: 'string', minLength: 1, maxLength: 6000 },
        related: {
          type: 'object',
          description: 'Choose at most one active record in this organization.',
          additionalProperties: false,
          properties: {
            leadId: uuid,
            contactId: uuid,
            companyId: uuid,
            dealId: uuid,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description:
      'Temporary review with summary, suggested tasks, source evidence and warnings.',
  })
  @ApiResponse({
    status: 422,
    description: 'Provider refusal or invalid structured output.',
  })
  @ApiResponse({
    status: 429,
    description: 'Processing admission or provider request limit reached.',
  })
  @ApiResponse({ status: 503, description: 'Processing unavailable.' })
  @ApiResponse({ status: 504, description: 'Provider processing timed out.' })
  async process(
    @Param('organizationId') organizationId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    response.once('close', abort);
    try {
      return await this.copilot.process(
        readWorkId(organizationId, 'Organization ID'),
        request.auth,
        readProcessRequest(body),
        controller.signal,
      );
    } finally {
      response.off('close', abort);
    }
  }

  @Post(':draftId/approve')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'draftId', schema: uuid })
  @ApiOperation({
    summary:
      'Save selected, explicitly approved CRM records in one transaction.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['approvalKey', 'tasks'],
      additionalProperties: false,
      properties: {
        approvalKey: {
          ...uuid,
          description: 'Reuse this key when retrying the same approval.',
        },
        tasks: {
          type: 'array',
          maxItems: 8,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['index', 'title', 'description', 'priority', 'dueDate'],
            properties: {
              index: { type: 'integer', minimum: 0, maximum: 7 },
              title: { type: 'string', maxLength: 120 },
              description: { type: 'string', maxLength: 1000 },
              priority: { type: 'string', enum: [...taskPriorities] },
              dueDate: { type: 'string', format: 'date', nullable: true },
              assigneeId: assignee,
            },
          },
        },
        note: {
          type: 'object',
          additionalProperties: false,
          required: ['body'],
          properties: {
            body: { type: 'string', maxLength: 1600 },
            assigneeId: assignee,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Receipt with created Task and Note identifiers.',
  })
  @ApiResponse({
    status: 404,
    description: 'Review unavailable in the current organization and session.',
  })
  @ApiResponse({
    status: 409,
    description: 'Review closed or selection unavailable.',
  })
  approve(
    @Param('organizationId') organizationId: string,
    @Param('draftId') id: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.copilot.approve(
      readWorkId(organizationId, 'Organization ID'),
      request.auth,
      readWorkId(id, 'Draft ID'),
      readApprovalRequest(body),
    );
  }

  @Post(':draftId/dismiss')
  @HttpCode(204)
  @ApiParam({ name: 'draftId', schema: uuid })
  @ApiOperation({ summary: 'Close a review without creating records.' })
  @ApiResponse({ status: 204, description: 'Review dismissed.' })
  async dismiss(
    @Param('organizationId') organizationId: string,
    @Param('draftId') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.copilot.dismiss(
      readWorkId(organizationId, 'Organization ID'),
      request.auth,
      readWorkId(id, 'Draft ID'),
    );
  }
}
