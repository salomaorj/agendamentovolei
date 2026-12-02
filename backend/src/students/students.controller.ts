import {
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
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { StudentsService } from './students.service.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';

@ApiTags('Alunos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Post()
  @ApiOperation({ summary: '[Admin] Cadastra um novo aluno na escolinha' })
  create(@Body() createStudentDto: CreateStudentDto) {
    return this.studentsService.create(createStudentDto);
  }

  @Get()
  @ApiOperation({
    summary: '[Admin] Lista todos os alunos cadastrados com filtros opcionais',
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'level', required: false })
  findAll(
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('level') level?: string,
  ) {
    return this.studentsService.findAll({ search, active, level });
  }

  @Get(':id')
  @ApiOperation({ summary: '[Admin] Busca um aluno pelo ID' })
  findOne(@Param('id') id: string) {
    return this.studentsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: '[Admin] Atualiza os dados de um aluno' })
  update(@Param('id') id: string, @Body() updateStudentDto: UpdateStudentDto) {
    return this.studentsService.update(id, updateStudentDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: '[Admin] Remove um aluno cadastrado e o desvincula das aulas',
  })
  remove(@Param('id') id: string) {
    return this.studentsService.remove(id);
  }
}
