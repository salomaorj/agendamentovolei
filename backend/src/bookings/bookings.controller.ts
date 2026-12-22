import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  BookingsService,
  type BookingVisibility,
} from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { QuickClassActionDto } from './dto/quick-class-action.dto.js';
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

class AddStudentToBookingDto {
  @IsMongoId({ message: 'ID do aluno inválido.' })
  @IsNotEmpty({ message: 'Informe o aluno a ser inserido.' })
  studentId: string;
}

class ToggleExternalCheckinDto {
  @IsBoolean({ message: 'Informe se o check-in foi feito (true ou false).' })
  checkedIn: boolean;
}

class UpdateRecurrenceEndDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'A data de término deve estar no formato YYYY-MM-DD.',
  })
  @IsNotEmpty({ message: 'Informe a data de término da recorrência.' })
  repeatEndDate: string;
}

class DeleteScopeQueryDto {
  @IsOptional()
  @IsIn(['single', 'future'])
  scope?: 'single' | 'future';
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
      '[Admin] Cria uma nova aula de 1 hora (ou série recorrente semanal) em Quadra 1 ou Quadra 2 (até 16 alunos)',
  })
  create(@Body() createBookingDto: CreateBookingDto) {
    return this.bookingsService.create(createBookingDto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lista aulas com filtros por data, quadra, nível, aluno e status',
  })
  findAll(
    @Query() query: QueryBookingDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.findAll(query, this.resolveVisibility(user));
  }

  @Get('history')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Histórico completo de aulas e alunos que jogaram',
  })
  getClassHistory(@Query() query: QueryBookingDto) {
    return this.bookingsService.getClassHistory(query);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Aluno] Lista as aulas em que o aluno está inscrito ou na fila de espera',
  })
  findMyClasses(@CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.findStudentClasses(user.studentId);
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

  @Post('quick-action/state')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Retorna o estado da aula e do aluno usando o token temporário enviado no WhatsApp',
  })
  getQuickActionState(@Body() dto: QuickClassActionDto) {
    return this.bookingsService.getQuickActionState(dto.token);
  }

  @Post('quick-action/checkin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '[Link WhatsApp] Confirma vaga na aula de forma atômica usando o token temporário',
  })
  quickActionCheckIn(@Body() dto: QuickClassActionDto) {
    return this.bookingsService.quickActionCheckIn(dto.token);
  }

  @Post('quick-action/checkout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '[Link WhatsApp] Retira a vaga do aluno de forma atômica e promove o 1º da fila',
  })
  quickActionCheckOut(@Body() dto: QuickClassActionDto) {
    return this.bookingsService.quickActionCheckOut(dto.token);
  }

  @Post('quick-action/waitlist/join')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '[Link WhatsApp] Insere o aluno na fila de espera de forma atômica',
  })
  quickActionJoinWaitlist(@Body() dto: QuickClassActionDto) {
    return this.bookingsService.quickActionJoinWaitlist(dto.token);
  }

  @Post('quick-action/waitlist/leave')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[Link WhatsApp] Remove o aluno da fila de espera',
  })
  quickActionLeaveWaitlist(@Body() dto: QuickClassActionDto) {
    return this.bookingsService.quickActionLeaveWaitlist(dto.token);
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
    summary:
      '[Aluno] Sai da aula, registra no histórico de saídas e promove automaticamente o 1º da fila de espera',
  })
  checkOut(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.checkOut(id, user.studentId);
  }

  @Post(':id/waitlist')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Aluno] Entra na fila de espera por ordem de chegada quando a aula estiver lotada (16/16)',
  })
  joinWaitlist(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.joinWaitlist(id, user.studentId);
  }

  @Delete(':id/waitlist')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Sai da fila de espera da aula',
  })
  leaveWaitlist(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    if (!user.studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    return this.bookingsService.leaveWaitlist(id, user.studentId, 'student');
  }

  @Delete(':id/waitlist/:studentId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Remove um aluno da fila de espera da aula',
  })
  adminRemoveFromWaitlist(
    @Param('id') id: string,
    @Param('studentId') studentId: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.leaveWaitlist(
      id,
      studentId,
      this.resolveVisibility(user),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Atualiza uma aula existente (notifica por e-mail e promove da fila se abrir vaga)',
  })
  update(@Param('id') id: string, @Body() updateBookingDto: UpdateBookingDto) {
    return this.bookingsService.update(id, updateBookingDto);
  }

  @Patch(':id/recurrence-end')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Define ou altera a data de término de uma série de aulas recorrentes',
  })
  updateRecurrenceEnd(
    @Param('id') id: string,
    @Body() body: UpdateRecurrenceEndDto,
  ) {
    return this.bookingsService.updateRecurrenceEndDate(id, body.repeatEndDate);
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

  @Post(':id/students')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Insere um aluno cadastrado na aula (até 16)',
  })
  addStudent(
    @Param('id') id: string,
    @Body() body: AddStudentToBookingDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.addStudentToBooking(
      id,
      body.studentId,
      this.resolveVisibility(user),
    );
  }

  @Post(':id/waitlist/students')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Insere um aluno cadastrado na fila de espera quando a aula estiver lotada (16/16)',
  })
  addStudentToWaitlist(
    @Param('id') id: string,
    @Body() body: AddStudentToBookingDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.addStudentToWaitlistByStaff(
      id,
      body.studentId,
      this.resolveVisibility(user),
    );
  }

  @Delete(':id/students/:studentId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Remove um aluno da aula, registra no histórico, notifica e promove automaticamente o 1º da fila',
  })
  removeStudent(
    @Param('id') id: string,
    @Param('studentId') studentId: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.removeStudentFromBooking(
      id,
      studentId,
      this.resolveVisibility(user),
    );
  }

  @Patch(':id/students/:studentId/external-checkin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Marca ou desmarca o check-in externo de um aluno inscrito na aula',
  })
  setStudentExternalCheckin(
    @Param('id') id: string,
    @Param('studentId') studentId: string,
    @Body() body: ToggleExternalCheckinDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.bookingsService.setStudentExternalCheckin(
      id,
      studentId,
      body.checkedIn,
      this.resolveVisibility(user),
    );
  }

  @Delete()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Apaga todas as aulas cadastradas no sistema',
  })
  removeAll() {
    return this.bookingsService.removeAll();
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Apaga uma aula (ou esta e futuras aulas da mesma série recorrente com ?scope=future)',
  })
  remove(@Param('id') id: string, @Query() query: DeleteScopeQueryDto) {
    return this.bookingsService.remove(id, query.scope ?? 'single');
  }

  private resolveVisibility(user?: AuthJwtPayload): BookingVisibility {
    if (!user) return 'public';
    if (user.role === UserRole.ADMIN) return 'admin';
    if (
      user.role === UserRole.COACH ||
      user.role === UserRole.COORDINATOR
    ) {
      return 'coach';
    }
    return 'student';
  }
}
