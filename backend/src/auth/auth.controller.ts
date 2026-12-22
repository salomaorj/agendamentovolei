import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import { GoogleRegisterDto } from './dto/google-register.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { AdminResetPasswordDto } from './dto/admin-reset-password.dto.js';
import { AdminUpdateEmailDto } from './dto/admin-update-email.dto.js';
import { AdminUpdateRoleDto } from './dto/admin-update-role.dto.js';
import { AdminPurgeUserDto } from './dto/admin-purge-user.dto.js';
import { CreateCoachDto } from './dto/create-coach.dto.js';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto.js';
import { UpdateWhatsAppNotificationsDto } from './dto/update-whatsapp-notifications.dto.js';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto.js';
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

  @Get('google/config')
  @ApiOperation({
    summary:
      'Informa se o login com Google está habilitado e retorna o Client ID público',
  })
  getGoogleConfig() {
    return this.authService.getGoogleConfig();
  }

  @Post('google')
  @ApiOperation({
    summary:
      'Autentica com conta Google (ou solicita telefone e nível para novos alunos)',
  })
  loginWithGoogle(@Body() dto: GoogleLoginDto) {
    return this.authService.loginWithGoogle(dto.idToken);
  }

  @Post('google/complete')
  @ApiOperation({
    summary:
      'Conclui o cadastro de novo aluno via Google informando telefone e nível obrigatórios',
  })
  completeGoogleRegistration(@Body() dto: GoogleRegisterDto) {
    return this.authService.completeGoogleRegistration(dto);
  }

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
    summary: 'Login com e-mail e senha (Admin, Professor, Recepção ou Aluno)',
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

  @Patch('me/whatsapp-notifications')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Aluno] Atualiza as preferências de notificações por WhatsApp do aluno autenticado',
  })
  updateMyWhatsAppNotifications(
    @CurrentUser() user: AuthJwtPayload,
    @Body() dto: UpdateWhatsAppNotificationsDto,
  ) {
    return this.authService.updateMyWhatsAppNotifications(user.sub, dto);
  }

  @Patch('me/profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Atualiza dados editáveis do perfil do aluno autenticado',
  })
  updateMyProfile(
    @CurrentUser() user: AuthJwtPayload,
    @Body() dto: UpdateMyProfileDto,
  ) {
    return this.authService.updateMyProfile(user.sub, dto);
  }

  @Get('users/:id/profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Retorna o perfil de um professor, recepção ou usuário aluno',
  })
  adminGetUserProfile(@Param('id') id: string) {
    return this.authService.adminGetUserProfile(id);
  }

  @Patch('users/:id/role')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera o tipo de perfil de qualquer usuário (admin, coach, coordinator ou student)',
  })
  adminUpdateUserRole(
    @Param('id') id: string,
    @Body() dto: AdminUpdateRoleDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.authService.adminUpdateUserRole(id, dto, user.sub);
  }

  @Patch('users/:id/promote-admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Torna um aluno, professor ou recepção administrador (o perfil anterior deixa de existir)',
  })
  adminPromoteToAdmin(
    @Param('id') id: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.authService.adminPromoteToAdmin(id, user.sub);
  }

  @Post('users/purge')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Remove completamente um usuário e aluno pelo e-mail (liberando novo cadastro)',
  })
  adminPurgeUserByEmail(
    @Body() dto: AdminPurgeUserDto,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.authService.adminPurgeUserByEmail(dto, user.sub);
  }

  @Patch('users/:id/password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera diretamente a senha de um professor, recepção ou usuário aluno',
  })
  adminResetUserPassword(
    @Param('id') id: string,
    @Body() dto: AdminResetPasswordDto,
  ) {
    return this.authService.adminResetUserPassword(id, dto);
  }

  @Patch('users/:id/email')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera diretamente o e-mail de um professor, recepção ou usuário aluno (exceto contas Google)',
  })
  adminUpdateUserEmail(
    @Param('id') id: string,
    @Body() dto: AdminUpdateEmailDto,
  ) {
    return this.authService.adminUpdateUserEmail(id, dto);
  }

  @Get('students/:studentId/profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Retorna o perfil e dados de acesso de um aluno pelo ID do aluno',
  })
  adminGetStudentProfile(@Param('studentId') studentId: string) {
    return this.authService.adminGetStudentProfile(studentId);
  }

  @Patch('students/:studentId/password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera (ou define) diretamente a senha de acesso de um aluno',
  })
  adminResetStudentPassword(
    @Param('studentId') studentId: string,
    @Body() dto: AdminResetPasswordDto,
  ) {
    return this.authService.adminResetStudentPassword(studentId, dto);
  }

  @Patch('students/:studentId/email')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Altera diretamente o e-mail de um aluno (exceto contas vinculadas ao Google)',
  })
  adminUpdateStudentEmail(
    @Param('studentId') studentId: string,
    @Body() dto: AdminUpdateEmailDto,
  ) {
    return this.authService.adminUpdateStudentEmail(studentId, dto);
  }

  @Get('admins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Lista contas de administradores cadastradas',
  })
  listAdmins() {
    return this.authService.listAdmins();
  }

  @Get('coaches')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Recepção] Lista contas de professores cadastradas',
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
    summary: '[Admin] Lista contas de recepção cadastradas',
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
      '[Admin] Cria uma conta de Recepção (mesmos poderes de Professor, visível apenas para Admin)',
  })
  createCoordinator(@Body() dto: CreateCoordinatorDto) {
    return this.authService.createCoordinator(dto);
  }

  @Delete('coordinators/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Remove uma conta de recepção' })
  removeCoordinator(@Param('id') id: string) {
    return this.authService.removeCoordinator(id);
  }
}
