import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StudentsService } from './students.service.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { QueryStudentDto } from './dto/query-student.dto.js';
import { QueryRegistrationLogDto } from './dto/query-registration-log.dto.js';
import { SubmitParqDto } from './dto/submit-parq.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthJwtPayload } from '../auth/auth.types.js';
import { UserRole } from '../auth/schemas/user.schema.js';

@ApiTags('Alunos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[Admin] Cadastra um novo aluno na escolinha' })
  create(@Body() createStudentDto: CreateStudentDto) {
    return this.studentsService.create(createStudentDto);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Lista todos os alunos cadastrados com filtros opcionais',
  })
  findAll(
    @Query() query: QueryStudentDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.studentsService.findAll(query, user.role);
  }

  @Get('registration-logs')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      '[Admin] Lista o log histórico de cadastros de alunos (inclui registros anteriores e excluídos)',
  })
  findRegistrationLogs(@Query() query: QueryRegistrationLogDto) {
    return this.studentsService.findRegistrationLogs(query);
  }

  @Get('me/parq')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: '[Aluno] Consulta o próprio questionário PAR-Q',
  })
  getMyParq(@CurrentUser() user: AuthJwtPayload) {
    return this.studentsService.getMyParq(user.studentId);
  }

  @Put('me/parq')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: '[Aluno] Preenche ou atualiza o próprio questionário PAR-Q',
  })
  submitMyParq(
    @CurrentUser() user: AuthJwtPayload,
    @Body() dto: SubmitParqDto,
  ) {
    return this.studentsService.submitMyParq(user.studentId, dto);
  }

  @Get(':id/parq')
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Consulta o questionário PAR-Q do aluno (CPF restrito ao Admin)',
  })
  getStudentParq(
    @Param('id') id: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.studentsService.getStudentParq(id, user.role);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiOperation({
    summary: '[Admin/Professor/Recepção] Busca um aluno pelo ID',
  })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthJwtPayload) {
    return this.studentsService.findOneForViewer(id, user.role);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: '[Admin] Atualiza os dados de um aluno' })
  update(@Param('id') id: string, @Body() updateStudentDto: UpdateStudentDto) {
    return this.studentsService.update(id, updateStudentDto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: '[Admin] Remove um aluno cadastrado e o desvincula das aulas',
  })
  remove(@Param('id') id: string) {
    return this.studentsService.remove(id);
  }
}
