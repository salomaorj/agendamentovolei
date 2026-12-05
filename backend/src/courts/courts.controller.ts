import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CourtsService } from './courts.service.js';
import { UpdateCourtDto } from './dto/update-court.dto.js';
import { ReorderCourtsDto } from './dto/reorder-courts.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';

@ApiTags('Quadras')
@Controller('courts')
export class CourtsController {
  constructor(private readonly courtsService: CourtsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista as quadras na ordem de exibição configurada',
  })
  findAll() {
    return this.courtsService.findAll();
  }

  @Patch('order')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Define a ordem de exibição das quadras na Home e nos menus',
  })
  reorder(@Body() dto: ReorderCourtsDto) {
    return this.courtsService.reorder(dto.courtIds);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca os detalhes de uma quadra específica' })
  findOne(@Param('id') id: string) {
    return this.courtsService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Atualiza nome, informações, horários, ordem ou status de manutenção da quadra',
  })
  update(@Param('id') id: string, @Body() updateCourtDto: UpdateCourtDto) {
    return this.courtsService.update(id, updateCourtDto);
  }
}
