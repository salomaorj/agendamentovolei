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
import {
  BookingsService,
  type BookingVisibility,
} from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { BookingStatus } from './schemas/booking.schema.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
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
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Cria uma nova aula de 1 hora em Quadra 1 ou Quadra 2 (até 16 alunos)',
  })
  create(@Body() createBookingDto: CreateBookingDto) {
    return this.bookingsService.create(createBookingDto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lista aulas com filtros por data, quadra, aluno e status',
  })
  findAll(
    @Query() query: QueryBookingDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.findAll(query, this.resolveVisibility(user));
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Lista as aulas em que o aluno autenticado está inscrito',
  })
  findMyClasses(@CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.findAll(
      { studentId: user.studentId },
      'student',
    );
  }

  @Get('schedule')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Retorna a grade diária das 2 quadras (visitantes veem apenas horários, nível e quantidade de alunos sem nomes)',
  })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-02' })
  getDailySchedule(
    @Query('date') date: string,
    @CurrentUser() user?: AuthJwtPayload,
  ) {
    return this.bookingsService.getDailySchedule(
      date,
      this.resolveVisibility(user),
    );
  }

  @Get('stats')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Retorna estatísticas do dia e ocupação das quadras',
  })
  @ApiQuery({ name: 'date', required: false, example: '2026-12-02' })
  getStats(
    @Query('date') date: string | undefined,
    @CurrentUser() user?: AuthJwtPayload,
  ) {
    return this.bookingsService.getStats(date, this.resolveVisibility(user));
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Busca uma aula pelo ID' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    return this.bookingsService.findOne(id, this.resolveVisibility(user));
  }

  @Post(':id/checkin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Atualiza uma aula existente (envia e-mail ao aluno se cancelada ou removido)',
  })
  update(@Param('id') id: string, @Body() updateBookingDto: UpdateBookingDto) {
    return this.bookingsService.update(id, updateBookingDto);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera o status de uma aula (envia e-mail aos alunos ao cancelar)',
  })
  updateStatus(@Param('id') id: string, @Body() body: UpdateBookingStatusDto) {
    return this.bookingsService.updateStatus(
      id,
      body.status,
      body.cancellationReason,
    );
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Cancela uma aula com motivo e notifica os alunos inscritos por e-mail',
  })
  cancelClass(@Param('id') id: string, @Body() body: CancelBookingDto) {
    return this.bookingsService.cancelClass(id, body.reason);
  }

  @Delete(':id/students/:studentId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Remove um aluno específico da aula e o notifica por e-mail',
  })
  removeStudent(
    @Param('id') id: string,
    @Param('studentId') studentId: string,
  ) {
    return this.bookingsService.removeStudentFromBooking(id, studentId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Apaga permanentemente uma aula e notifica alunos inscritos por e-mail',
  })
  remove(@Param('id') id: string) {
    return this.bookingsService.remove(id);
  }

  private resolveVisibility(user?: AuthJwtPayload): BookingVisibility {
    if (!user) return 'public';
    return user.role === UserRole.ADMIN ? 'admin' : 'student';
  }
}
