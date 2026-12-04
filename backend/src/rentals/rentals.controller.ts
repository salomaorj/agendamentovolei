import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, Matches } from 'class-validator';
import { RentalsService, type RentalVisibility } from './rentals.service.js';
import { CreateRentalDto } from './dto/create-rental.dto.js';
import { UpdateRentalDto } from './dto/update-rental.dto.js';
import { QueryRentalDto } from './dto/query-rental.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';
import type { AuthJwtPayload } from '../auth/auth.types.js';

class UpdateRentalRecurrenceEndDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'A data de término deve estar no formato YYYY-MM-DD.',
  })
  @IsNotEmpty({ message: 'Informe a data de término da recorrência.' })
  repeatEndDate: string;
}

class DeleteRentalScopeQueryDto {
  @IsOptional()
  @IsIn(['single', 'future'])
  scope?: 'single' | 'future';
}

@ApiTags('Aluguel de Quadra')
@Controller('rentals')
export class RentalsController {
  constructor(private readonly rentalsService: RentalsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Coordenador] Habilita um horário de aluguel de quadra (ou série recorrente semanal) com valor em reais',
  })
  create(@Body() createRentalDto: CreateRentalDto) {
    return this.rentalsService.create(createRentalDto);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Lista horários de aluguel com filtros por data, quadra e status',
  })
  findAll(
    @Query() query: QueryRentalDto,
    @CurrentUser() user?: AuthJwtPayload,
  ) {
    return this.rentalsService.findAll(
      query,
      this.resolveVisibility(user),
      user?.studentId ?? null,
    );
  }

  @Get('schedule')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Retorna a grade diária de horários habilitados para aluguel',
  })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-05' })
  getDailySchedule(
    @Query('date') date: string,
    @CurrentUser() user?: AuthJwtPayload,
  ) {
    return this.rentalsService.getDailySchedule(
      date,
      this.resolveVisibility(user),
      user?.studentId ?? null,
    );
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Lista as reservas de aluguel de quadra do aluno',
  })
  findMine(@CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.rentalsService.findStudentRentals(user.studentId);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Busca um horário de aluguel pelo ID' })
  findOne(@Param('id') id: string, @CurrentUser() user?: AuthJwtPayload) {
    return this.rentalsService.findOne(
      id,
      this.resolveVisibility(user),
      user?.studentId ?? null,
    );
  }

  @Post(':id/reserve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Reserva um horário disponível de aluguel de quadra',
  })
  reserve(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.rentalsService.reserve(id, user.studentId);
  }

  @Delete(':id/reserve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Cancela sua própria reserva de aluguel de quadra',
  })
  cancelReservation(
    @Param('id') id: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.rentalsService.cancelReservation(id, user.studentId);
  }

  @Post(':id/release')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Coordenador] Libera a reserva de um aluno e torna o horário disponível novamente',
  })
  releaseReservation(@Param('id') id: string) {
    return this.rentalsService.releaseReservationByStaff(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin/Coordenador] Atualiza um horário de aluguel existente',
  })
  update(@Param('id') id: string, @Body() updateRentalDto: UpdateRentalDto) {
    return this.rentalsService.update(id, updateRentalDto);
  }

  @Patch(':id/recurrence-end')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Coordenador] Altera a data de término de uma série de aluguéis recorrentes',
  })
  updateRecurrenceEnd(
    @Param('id') id: string,
    @Body() body: UpdateRentalRecurrenceEndDto,
  ) {
    return this.rentalsService.updateRecurrenceEndDate(id, body.repeatEndDate);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Coordenador] Apaga um horário de aluguel (ou este e futuros da mesma série com ?scope=future)',
  })
  remove(
    @Param('id') id: string,
    @Query() query: DeleteRentalScopeQueryDto,
  ) {
    return this.rentalsService.remove(id, query.scope ?? 'single');
  }

  private resolveVisibility(user?: AuthJwtPayload): RentalVisibility {
    if (!user) return 'public';
    if (
      user.role === UserRole.ADMIN ||
      user.role === UserRole.COORDINATOR ||
      user.role === UserRole.COACH
    ) {
      return 'staff';
    }
    return 'student';
  }
}
