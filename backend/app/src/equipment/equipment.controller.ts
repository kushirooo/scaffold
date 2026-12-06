import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { apiError } from '../common/api-error.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CreateEquipmentAssignmentDto } from './dto/create-equipment-assignment.dto.js';
import { CreateEquipmentDto } from './dto/create-equipment.dto.js';
import { CreateEquipmentTypeDto } from './dto/create-equipment-type.dto.js';
import { ListEquipmentQueryDto } from './dto/list-equipment-query.dto.js';
import { UpdateEquipmentDto } from './dto/update-equipment.dto.js';
import { UpdateEquipmentStatusDto } from './dto/update-equipment-status.dto.js';
import { EquipmentService } from './equipment.service.js';

@Controller('equipment')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListEquipmentQueryDto,
  ) {
    this.requireProjectManager(user);
    return { data: await this.equipment.list(query) };
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateEquipmentDto,
  ) {
    this.requireProjectManager(user);
    return {
      message: 'Equipment added successfully.',
      data: await this.equipment.create(user, input),
    };
  }

  @Patch(':equipmentId')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('equipmentId', ParseUuidPipe) equipmentId: string,
    @Body() input: UpdateEquipmentDto,
  ) {
    this.requireProjectManager(user);
    return {
      message: 'Equipment updated successfully.',
      data: await this.equipment.update(user, equipmentId, input),
    };
  }

  @Post(':equipmentId/assignments')
  async assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('equipmentId', ParseUuidPipe) equipmentId: string,
    @Body() input: CreateEquipmentAssignmentDto,
  ) {
    this.requireProjectManager(user);
    return {
      message: 'Equipment assigned successfully.',
      data: await this.equipment.assign(user, equipmentId, input),
    };
  }

  @Get(':equipmentId/assignments')
  async assignmentHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('equipmentId', ParseUuidPipe) equipmentId: string,
  ) {
    this.requireProjectManager(user);
    return { data: await this.equipment.assignmentHistory(equipmentId) };
  }

  @Get(':equipmentId/status-history')
  async statusHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('equipmentId', ParseUuidPipe) equipmentId: string,
  ) {
    this.requireProjectManager(user);
    return { data: await this.equipment.statusHistory(equipmentId) };
  }

  @Patch(':equipmentId/status')
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('equipmentId', ParseUuidPipe) equipmentId: string,
    @Body() input: UpdateEquipmentStatusDto,
  ) {
    this.requireProjectManager(user);
    const result = await this.equipment.updateStatus(user, equipmentId, input);
    return {
      message: result.unchanged
        ? 'Equipment already has this status.'
        : 'Equipment status updated.',
      data: result.item,
    };
  }

  @Get('types')
  async listTypes(@CurrentUser() user: AuthenticatedUser) {
    this.requireProjectManager(user);
    return { data: await this.equipment.listTypes() };
  }

  @Post('types')
  async createType(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateEquipmentTypeDto,
  ) {
    this.requireProjectManager(user);
    return {
      message: 'Equipment type created successfully.',
      data: await this.equipment.createType(input.name),
    };
  }

  @Delete('types/:typeId')
  async deleteType(
    @CurrentUser() user: AuthenticatedUser,
    @Param('typeId', ParseUuidPipe) typeId: string,
  ) {
    this.requireProjectManager(user);
    await this.equipment.deleteType(typeId);
    return { message: 'Equipment type deleted successfully.' };
  }

  @Get('projects/:projectId/cost')
  async projectEquipmentCost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    this.requireProjectManager(user);
    return { data: await this.equipment.projectCost(user, projectId) };
  }

  private requireProjectManager(user: AuthenticatedUser): void {
    if (user.role !== 'PROJECT_MANAGER') {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'You do not have permission to do this.',
      );
    }
  }
}
