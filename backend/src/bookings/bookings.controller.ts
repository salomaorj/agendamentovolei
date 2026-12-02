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
  ApiPropertyOptional,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { BookingsService } from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { BookingStatus } from './schemas/booking.schema.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';
import type { AuthJwtPayload } from '../auth/auth.types.js';

class UpdateBookingStatusDto {
  @IsEnum(BookingStatus)
  status: BookingStatus;

  @ApiPropertyOptional({ example: 'Chuva / condições climáticas' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cancellationReason?: string;
}

class CancelBookingDto {
  @ApiPropertyOptional({ example: 'Falta de alunos (quórum mínimo)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

@ApiTags('Aulas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      '[Admin] Cria uma nova aula de 1 hora em Quadra 1 ou Quadra 2 (até 16 alunos)',
  })
  create(@Body() createBookingDto: CreateBookingDto) {
    return this.bookingsService.create(createBookingDto);
  }

  @Get()
  @ApiOperation({
    summary: 'Lista aulas com filtros por data, quadra, aluno e status',
  })
  findAll(
    @Query() query: QueryBookingDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    const isAdmin = user.role === UserRole.ADMIN;
    return this.bookingsService.findAll(query, isAdmin);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: '[Aluno] Lista as aulas em que o aluno autenticado está inscrito',
  })
  findMyClasses(@CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.findAll({ studentId: user.studentId }, false);
  }

  @Get('schedule')
  @ApiOperation({
    summary: 'Retorna a grade diária das 2 quadras com aulas e vagas ocupadas',
  })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-02' })
  getDailySchedule(
    @Query('date') date: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    const isAdmin = user.role === UserRole.ADMIN;
    return this.bookingsService.getDailySchedule(date, isAdmin);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Retorna estatísticas do dia, ocupação das quadras e alunos ativos',
  })
  @ApiQuery({ name: 'date', required: false, example: '2026-12-02' })
  getStats(
    @Query('date') date: string | undefined,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    const isAdmin = user.role === UserRole.ADMIN;
    return this.bookingsService.getStats(date, isAdmin);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Busca uma aula pelo ID' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    const isAdmin = user.role === UserRole.ADMIN;
    return this.bookingsService.findOne(id, isAdmin);
  }

  @Post(':id/checkin')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      '[Aluno] Faz check-in (reserva 1 das 16 vagas) na aula selecionada',
  })
  checkIn(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.checkIn(id, user.studentId);
  }

  @Delete(':id/checkin')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: '[Aluno] Cancela o próprio check-in e libera a vaga na aula',
  })
  checkOut(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.checkOut(id, user.studentId);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      '[Admin] Atualiza uma aula existente com validação de horário e conflitos',
  })
  update(@Param('id') id: string, @Body() updateBookingDto: UpdateBookingDto) {
    return this.bookingsService.update(id, updateBookingDto);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      '[Admin] Altera o status de uma aula (incluindo motivo de cancelamento)',
  })
  updateStatus(@Param('id') id: string, @Body() body: UpdateBookingStatusDto) {
    return this.bookingsService.updateStatus(
      id,
      body.status,
      body.cancellationReason,
    );
  }

  @Post(':id/cancel')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      '[Admin] Cancela uma aula informando o motivo (ex: chuva, falta de alunos)',
  })
  cancelClass(@Param('id') id: string, @Body() body: CancelBookingDto) {
    return this.bookingsService.cancelClass(id, body.reason);
  }

  @Delete(':id/students/:studentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: '[Admin] Remove um aluno específico da aula',
  })
  removeStudent(
    @Param('id') id: string,
    @Param('studentId') studentId: string,
  ) {
    return this.bookingsService.removeStudentFromBooking(id, studentId);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[Admin] Remove permanentemente uma aula' })
  remove(@Param('id') id: string) {
    return this.bookingsService.remove(id);
  }
}
