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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TournamentsService } from './tournaments.service.js';
import { CreateGuestDto } from './dto/create-guest.dto.js';
import { UpdateGuestDto } from './dto/update-guest.dto.js';
import { UpdateCategoryConfigDto } from './dto/update-category-config.dto.js';
import { SelfEnrollDto } from './dto/self-enroll.dto.js';
import { AdminEnrollDto } from './dto/admin-enroll.dto.js';
import { UpdateMatchScoreDto } from './dto/update-match-score.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { UserRole } from '../auth/schemas/user.schema.js';
import type { AuthJwtPayload } from '../auth/auth.types.js';

@ApiTags('Torneio')
@Controller('tournaments')
export class TournamentsController {
  constructor(private readonly tournamentsService: TournamentsService) {}

  @Get('categories')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Lista todas as categorias do torneio com inscritos, grupos, placares, chaves e pódio (público)',
  })
  listCategories(@CurrentUser() user?: AuthJwtPayload) {
    return this.tournamentsService.listCategories(user);
  }

  @Get('eligible-partners')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COACH,
    UserRole.COORDINATOR,
    UserRole.STUDENT,
  )
  @ApiBearerAuth()
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiOperation({
    summary:
      'Lista alunos ativos elegíveis para inscrição em duplas (sem expor telefone ou e-mail)',
  })
  listEligiblePartners(
    @Query('categoryId') categoryId?: string,
    @CurrentUser() user?: AuthJwtPayload,
  ) {
    return this.tournamentsService.listEligiblePartners(categoryId, user);
  }

  @Post('categories/:id/enroll')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Aluno] Inscreve o aluno autenticado (ou sua dupla) na categoria',
  })
  selfEnroll(
    @Param('id') categoryId: string,
    @CurrentUser() user: AuthJwtPayload,
    @Body() dto: SelfEnrollDto,
  ) {
    return this.tournamentsService.selfEnroll(
      categoryId,
      user.sub,
      user.studentId,
      dto,
    );
  }

  @Delete('categories/:id/enroll')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Aluno] Cancela a própria inscrição na categoria antes do sorteio dos grupos',
  })
  selfWithdraw(
    @Param('id') categoryId: string,
    @CurrentUser() user: AuthJwtPayload,
  ) {
    return this.tournamentsService.selfWithdraw(
      categoryId,
      user.sub,
      user.studentId,
    );
  }

  @Patch('categories/:id/config')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Atualiza data, pontos por set, sets para vencer e abertura de inscrições',
  })
  updateCategoryConfig(
    @Param('id') categoryId: string,
    @Body() dto: UpdateCategoryConfigDto,
  ) {
    return this.tournamentsService.updateCategoryConfig(categoryId, dto);
  }

  @Post('categories/:id/entries')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Inscreve dupla ou participante (alunos e/ou convidados) na categoria',
  })
  adminAddEntry(@Param('id') categoryId: string, @Body() dto: AdminEnrollDto) {
    return this.tournamentsService.adminAddEntry(categoryId, dto);
  }

  @Delete('categories/:id/entries/:entryId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Remove uma inscrição da categoria antes do sorteio dos grupos',
  })
  adminRemoveEntry(
    @Param('id') categoryId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.tournamentsService.adminRemoveEntry(categoryId, entryId);
  }

  @Post('categories/:id/draw-groups')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Realiza o sorteio automatizado dos grupos e jogos da 1ª fase',
  })
  drawGroups(@Param('id') categoryId: string) {
    return this.tournamentsService.drawGroups(categoryId);
  }

  @Post('categories/:id/groups/:groupId/resolve-tie')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Sorteia o desempate de um grupo quando todos os critérios numéricos empatam',
  })
  resolveGroupTie(
    @Param('id') categoryId: string,
    @Param('groupId') groupId: string,
  ) {
    return this.tournamentsService.resolveGroupTie(categoryId, groupId);
  }

  @Post('categories/:id/draw-next-phase')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Sorteia o mata-mata (Ouro/Prata) ou a Fase Final do Rei da Praia',
  })
  drawNextPhase(@Param('id') categoryId: string) {
    return this.tournamentsService.drawNextPhase(categoryId);
  }

  @Post('categories/:id/reset-phase')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Volta uma fase da categoria para refazer sorteio',
  })
  resetPhase(@Param('id') categoryId: string) {
    return this.tournamentsService.resetPhase(categoryId);
  }

  @Patch('categories/:id/matches/:matchId/score')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.COACH, UserRole.COORDINATOR)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin/Professor/Coordenador] Atualiza placar ponto a ponto, placar final ou zera jogo',
  })
  updateMatchScore(
    @Param('id') categoryId: string,
    @Param('matchId') matchId: string,
    @Body() dto: UpdateMatchScoreDto,
  ) {
    return this.tournamentsService.updateMatchScore(categoryId, matchId, dto);
  }

  @Get('guests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Lista participantes convidados externos do torneio',
  })
  listGuests() {
    return this.tournamentsService.listGuests();
  }

  @Post('guests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      '[Admin] Cadastra participante externo exclusivo para o torneio (não-aluno)',
  })
  createGuest(@Body() dto: CreateGuestDto) {
    return this.tournamentsService.createGuest(dto);
  }

  @Patch('guests/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Atualiza dados de um participante convidado do torneio',
  })
  updateGuest(@Param('id') id: string, @Body() dto: UpdateGuestDto) {
    return this.tournamentsService.updateGuest(id, dto);
  }

  @Delete('guests/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Exclui um participante convidado do torneio',
  })
  removeGuest(@Param('id') id: string) {
    return this.tournamentsService.removeGuest(id);
  }
}
