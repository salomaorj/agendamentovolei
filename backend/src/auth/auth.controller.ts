import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { CreateCoachDto } from './dto/create-coach.dto.js';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { Roles } from './decorators/roles.decorator.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { UserRole } from './schemas/user.schema.js';
import type { AuthJwtPayload } from './auth.types.js';

@ApiTags('Autenticação')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({
    summary:
      'Cria conta de Aluno com e-mail e senha para reservar vagas nas aulas',
  })
  register(@Body() dto: RegisterDto) {
    return this.authService.registerStudent(dto);
  }

  @Post('login')
  @ApiOperation({
    summary: 'Login com e-mail e senha (Admin, Professor, Coordenador ou Aluno)',
  })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retorna o perfil autenticado atual' })
  getProfile(@CurrentUser() user: AuthJwtPayload) {
    return this.authService.getProfile(user.sub);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Altera a senha do usuário autenticado' })
  changePassword(
    @CurrentUser() user: AuthJwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.sub, dto);
  }

  @Get('coaches')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Coordenador] Lista contas de professores cadastradas',
  })
  listCoaches() {
    return this.authService.listCoaches();
  }

  @Post('coaches')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Cria uma conta de Professor (com acesso à grade, fila e histórico de saídas)',
  })
  createCoach(@Body() dto: CreateCoachDto) {
    return this.authService.createCoach(dto);
  }

  @Delete('coaches/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Remove uma conta de professor' })
  removeCoach(@Param('id') id: string) {
    return this.authService.removeCoach(id);
  }

  @Get('coordinators')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Lista contas de coordenadores cadastradas',
  })
  listCoordinators() {
    return this.authService.listCoordinators();
  }

  @Post('coordinators')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Cria uma conta de Coordenador (mesmos poderes de Professor, visível apenas para Admin)',
  })
  createCoordinator(@Body() dto: CreateCoordinatorDto) {
    return this.authService.createCoordinator(dto);
  }

  @Delete('coordinators/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Remove uma conta de coordenador' })
  removeCoordinator(@Param('id') id: string) {
    return this.authService.removeCoordinator(id);
  }
}
