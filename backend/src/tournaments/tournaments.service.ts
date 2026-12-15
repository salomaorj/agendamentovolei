import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'node:crypto';
import { isValidObjectId, Model } from 'mongoose';
import {
  TournamentCategory,
  TournamentCategoryDocument,
  TournamentEntry,
  TournamentFormat,
  TournamentMatch,
  TournamentPlayerRef,
  TournamentPlayerSource,
  TournamentStatus,
} from './schemas/tournament-category.schema.js';
import {
  TournamentGuest,
  TournamentGuestDocument,
} from './schemas/tournament-guest.schema.js';
import {
  Student,
  StudentDocument,
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import type { AuthJwtPayload } from '../auth/auth.types.js';
import { CreateGuestDto } from './dto/create-guest.dto.js';
import { UpdateGuestDto } from './dto/update-guest.dto.js';
import { UpdateCategoryConfigDto } from './dto/update-category-config.dto.js';
import { SelfEnrollDto } from './dto/self-enroll.dto.js';
import { AdminEnrollDto } from './dto/admin-enroll.dto.js';
import { UpdateMatchScoreDto } from './dto/update-match-score.dto.js';
import {
  applyPointDelta,
  computeGroupStandings,
  computePodium,
  generateDoublesGroupStage,
  generateDoublesKnockout,
  generateKingOfBeachFinalStage,
  generateKingOfBeachGroupStage,
  type GroupStandingsResult,
  isCategoryReadyToComplete,
  propagateKnockoutResult,
  resolveGroupTieBreak,
  validateAndApplyFinalSets,
} from './tournament-engine.js';

const DEFAULT_CATEGORIES: ReadonlyArray<{
  slug: string;
  name: string;
  categoryLabel: string;
  format: TournamentFormat;
  date: string;
  maxEntries: number;
  pointsToWin: number;
  setsToWin: number;
  registrationOpen: boolean;
  status: TournamentStatus;
  displayOrder: number;
}> = [
  {
    slug: 'mista-iniciante',
    name: 'Duplas Mistas — Iniciante / Iniciante Plus',
    categoryLabel: 'Iniciante / Iniciante Plus',
    format: TournamentFormat.DOUBLES_MIXED,
    date: '2026-12-26',
    maxEntries: 16,
    pointsToWin: 18,
    setsToWin: 1,
    registrationOpen: true,
    status: TournamentStatus.REGISTRATION,
    displayOrder: 1,
  },
  {
    slug: 'mista-intermediario',
    name: 'Duplas Mistas — Intermediário / Intermediário Plus',
    categoryLabel: 'Intermediário / Intermediário Plus',
    format: TournamentFormat.DOUBLES_MIXED,
    date: '2026-12-26',
    maxEntries: 16,
    pointsToWin: 18,
    setsToWin: 1,
    registrationOpen: true,
    status: TournamentStatus.REGISTRATION,
    displayOrder: 2,
  },
  {
    slug: 'masculina-intermediario',
    name: 'Duplas Masculinas — Intermediário / Intermediário Plus',
    categoryLabel: 'Intermediário / Intermediário Plus',
    format: TournamentFormat.DOUBLES_MALE,
    date: '2026-12-27',
    maxEntries: 16,
    pointsToWin: 18,
    setsToWin: 1,
    registrationOpen: true,
    status: TournamentStatus.REGISTRATION,
    displayOrder: 3,
  },
  {
    slug: 'rei-da-praia-masculino',
    name: 'Rei da Praia Masculino — Intermediário / Intermediário Plus',
    categoryLabel: 'Intermediário / Intermediário Plus',
    format: TournamentFormat.KING_OF_THE_BEACH,
    date: '',
    maxEntries: 8,
    pointsToWin: 18,
    setsToWin: 1,
    registrationOpen: true,
    status: TournamentStatus.REGISTRATION,
    displayOrder: 4,
  },
];

@Injectable()
export class TournamentsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TournamentsService.name);

  constructor(
    @InjectModel(TournamentCategory.name)
    private readonly categoryModel: Model<TournamentCategoryDocument>,
    @InjectModel(TournamentGuest.name)
    private readonly guestModel: Model<TournamentGuestDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seedDefaultCategories();
  }

  async seedDefaultCategories(): Promise<void> {
    await Promise.all(
      DEFAULT_CATEGORIES.map((category) =>
        this.categoryModel
          .updateOne(
            { slug: category.slug },
            {
              $setOnInsert: {
                ...category,
                entries: [],
                groups: [],
                matches: [],
              },
            },
            { upsert: true },
          )
          .exec(),
      ),
    );
    this.logger.log('4 categorias do Torneio de Fim de Ano garantidas no MongoDB.');
  }

  async listCategories(currentUser?: AuthJwtPayload) {
    const categories = await this.categoryModel
      .find()
      .sort({ displayOrder: 1 })
      .exec();

    return categories.map((cat) => this.serializeCategory(cat, currentUser));
  }

  async listEligiblePartners(
    categoryId?: string,
    currentUser?: AuthJwtPayload,
  ) {
    let excludedStudentIds = new Set<string>();
    let requiredGender: StudentGender | null = null;

    if (currentUser?.studentId) {
      excludedStudentIds.add(currentUser.studentId);
    }

    if (categoryId) {
      const category = await this.findCategoryById(categoryId);
      excludedStudentIds = new Set([
        ...excludedStudentIds,
        ...category.entries.flatMap((entry) =>
          entry.players
            .filter((p) => p.source === TournamentPlayerSource.STUDENT)
            .map((p) => p.refId),
        ),
      ]);

      if (
        category.format === TournamentFormat.DOUBLES_MALE ||
        category.format === TournamentFormat.KING_OF_THE_BEACH
      ) {
        requiredGender = StudentGender.MASCULINO;
      } else if (
        category.format === TournamentFormat.DOUBLES_MIXED &&
        currentUser?.studentId
      ) {
        const self = await this.studentModel
          .findById(currentUser.studentId)
          .select('gender')
          .lean()
          .exec();
        if (self?.gender === StudentGender.MASCULINO) {
          requiredGender = StudentGender.FEMININO;
        } else if (self?.gender === StudentGender.FEMININO) {
          requiredGender = StudentGender.MASCULINO;
        }
      }
    }

    const query: Record<string, unknown> = { active: true };
    if (requiredGender) {
      query.gender = requiredGender;
    }

    const students = await this.studentModel
      .find(query)
      .select('_id name level gender')
      .sort({ name: 1 })
      .lean()
      .exec();

    return students
      .filter((s) => !excludedStudentIds.has(s._id.toString()))
      .map((s) => ({
        _id: s._id.toString(),
        name: s.name,
        level: s.level,
        gender: s.gender ?? null,
      }));
  }

  async selfEnroll(
    categoryId: string,
    userId: string,
    studentId: string | null,
    dto: SelfEnrollDto,
  ) {
    if (!studentId || !isValidObjectId(studentId)) {
      throw new BadRequestException(
        'Apenas alunos com perfil ativo podem se inscrever no torneio.',
      );
    }

    const category = await this.findCategoryById(categoryId);
    if (category.status !== TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'As inscrições foram encerradas porque os grupos já foram sorteados.',
      );
    }
    if (!category.registrationOpen) {
      throw new BadRequestException(
        'As inscrições para esta categoria estão fechadas no momento.',
      );
    }
    if (category.entries.length >= category.maxEntries) {
      throw new BadRequestException(
        `Esta categoria já atingiu o limite máximo de ${category.maxEntries} inscrições.`,
      );
    }

    const selfStudent = await this.studentModel.findById(studentId).exec();
    if (!selfStudent || !selfStudent.active) {
      throw new BadRequestException('Seu perfil de aluno não está ativo.');
    }

    const selfRef = this.toStudentPlayerRef(selfStudent);
    const players: TournamentPlayerRef[] = [selfRef];

    if (category.format !== TournamentFormat.KING_OF_THE_BEACH) {
      const partnerId = dto.partnerStudentId?.trim() ?? '';
      if (!partnerId || !isValidObjectId(partnerId)) {
        throw new BadRequestException(
          'Selecione o(a) parceiro(a) da sua dupla para concluir a inscrição.',
        );
      }
      if (partnerId === selfStudent._id.toString()) {
        throw new BadRequestException(
          'Você não pode formar dupla consigo mesmo(a).',
        );
      }
      const partner = await this.studentModel.findById(partnerId).exec();
      if (!partner || !partner.active) {
        throw new NotFoundException('Parceiro(a) não encontrado(a) ou inativo(a).');
      }
      players.push(this.toStudentPlayerRef(partner));
    }

    this.validatePlayersForCategory(category, players);

    const entry: TournamentEntry = {
      id: randomUUID(),
      displayName: players.map((p) => p.name).join(' / '),
      players,
      registeredByUserId: userId,
      createdAt: new Date(),
    };

    category.entries.push(entry);
    category.markModified('entries');
    await category.save();

    return this.serializeCategory(category, {
      sub: userId,
      email: '',
      name: '',
      role: 'student' as AuthJwtPayload['role'],
      studentId,
    });
  }

  async selfWithdraw(
    categoryId: string,
    userId: string,
    studentId: string | null,
  ) {
    if (!studentId) {
      throw new BadRequestException('Perfil de aluno não identificado.');
    }

    const category = await this.findCategoryById(categoryId);
    if (category.status !== TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'Não é possível cancelar a inscrição após o sorteio dos grupos.',
      );
    }

    const idx = category.entries.findIndex((entry) =>
      entry.players.some(
        (p) =>
          p.source === TournamentPlayerSource.STUDENT && p.refId === studentId,
      ),
    );

    if (idx === -1) {
      throw new NotFoundException(
        'Você não possui inscrição ativa nesta categoria.',
      );
    }

    category.entries.splice(idx, 1);
    category.markModified('entries');
    await category.save();

    return this.serializeCategory(category, {
      sub: userId,
      email: '',
      name: '',
      role: 'student' as AuthJwtPayload['role'],
      studentId,
    });
  }

  async updateCategoryConfig(categoryId: string, dto: UpdateCategoryConfigDto) {
    const category = await this.findCategoryById(categoryId);

    const hasScoredMatches = category.matches.some(
      (m) =>
        !m.isBye &&
        (m.status !== 'pending' || m.sets.length > 0),
    );

    if (
      hasScoredMatches &&
      ((dto.pointsToWin !== undefined && dto.pointsToWin !== category.pointsToWin) ||
        (dto.setsToWin !== undefined && dto.setsToWin !== category.setsToWin))
    ) {
      throw new BadRequestException(
        'Não é possível alterar a pontuação ou quantidade de sets após o início dos placares.',
      );
    }

    if (dto.date !== undefined) category.date = dto.date.trim();
    if (dto.pointsToWin !== undefined) category.pointsToWin = dto.pointsToWin;
    if (dto.setsToWin !== undefined) category.setsToWin = dto.setsToWin;
    if (dto.registrationOpen !== undefined) {
      category.registrationOpen = dto.registrationOpen;
    }

    await category.save();
    return this.serializeCategory(category);
  }

  async adminAddEntry(categoryId: string, dto: AdminEnrollDto) {
    const category = await this.findCategoryById(categoryId);
    if (category.status !== TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'Não é possível adicionar inscrições após o sorteio dos grupos. Volte para a fase de inscrições se precisar editar participantes.',
      );
    }
    if (category.entries.length >= category.maxEntries) {
      throw new BadRequestException(
        `Esta categoria já atingiu o limite máximo de ${category.maxEntries} inscrições.`,
      );
    }

    const players: TournamentPlayerRef[] = [];
    for (const item of dto.players) {
      if (item.source === TournamentPlayerSource.STUDENT) {
        const student = await this.studentModel.findById(item.refId).exec();
        if (!student || !student.active) {
          throw new NotFoundException('Aluno não encontrado ou inativo.');
        }
        players.push(this.toStudentPlayerRef(student));
      } else {
        const guest = await this.guestModel.findById(item.refId).exec();
        if (!guest) {
          throw new NotFoundException('Convidado não encontrado.');
        }
        players.push({
          source: TournamentPlayerSource.GUEST,
          refId: guest._id.toString(),
          name: guest.name,
          gender: guest.gender,
          level: guest.level,
        });
      }
    }

    this.validatePlayersForCategory(category, players);

    const entry: TournamentEntry = {
      id: randomUUID(),
      displayName: players.map((p) => p.name).join(' / '),
      players,
      registeredByUserId: null,
      createdAt: new Date(),
    };

    category.entries.push(entry);
    category.markModified('entries');
    await category.save();

    return this.serializeCategory(category);
  }

  async adminRemoveEntry(categoryId: string, entryId: string) {
    const category = await this.findCategoryById(categoryId);
    if (category.status !== TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'Não é possível remover inscritos após o sorteio dos grupos.',
      );
    }

    const idx = category.entries.findIndex((e) => e.id === entryId);
    if (idx === -1) {
      throw new NotFoundException('Inscrição não encontrada nesta categoria.');
    }

    category.entries.splice(idx, 1);
    category.markModified('entries');
    await category.save();

    return this.serializeCategory(category);
  }

  async drawGroups(categoryId: string) {
    const category = await this.findCategoryById(categoryId);
    if (category.status !== TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'Os grupos já foram sorteados. Use "Refazer fase" se desejar sortear novamente.',
      );
    }

    const result =
      category.format === TournamentFormat.KING_OF_THE_BEACH
        ? generateKingOfBeachGroupStage(category.entries)
        : generateDoublesGroupStage(category.entries);

    category.groups = result.groups;
    category.matches = result.matches;
    category.status = result.status;
    category.markModified('groups');
    category.markModified('matches');
    await category.save();

    return this.serializeCategory(category);
  }

  async resolveGroupTie(categoryId: string, groupId: string) {
    const category = await this.findCategoryById(categoryId);
    const group = category.groups.find((g) => g.id === groupId);
    if (!group) {
      throw new NotFoundException('Grupo não encontrado nesta categoria.');
    }

    const standings = computeGroupStandings(
      group,
      category.entries,
      category.matches,
    );
    const tieBreakOrder = resolveGroupTieBreak(standings);
    group.tieBreakOrder = tieBreakOrder;

    // If this was the KOB final group, update completion state
    if (
      category.format === TournamentFormat.KING_OF_THE_BEACH &&
      group.stage === 'final_group'
    ) {
      const updatedStandings = category.groups.map((g) =>
        computeGroupStandings(g, category.entries, category.matches),
      );
      if (
        isCategoryReadyToComplete(
          category.format,
          category.status,
          category.matches,
          updatedStandings,
        )
      ) {
        category.status = TournamentStatus.COMPLETED;
      }
    }

    category.markModified('groups');
    await category.save();
    return this.serializeCategory(category);
  }

  async drawNextPhase(categoryId: string) {
    const category = await this.findCategoryById(categoryId);

    if (category.format === TournamentFormat.KING_OF_THE_BEACH) {
      if (category.status !== TournamentStatus.GROUPS) {
        throw new BadRequestException(
          'A Fase Final do Rei da Praia só pode ser sorteada a partir da Fase de Grupos.',
        );
      }

      const groupMatches = category.matches.filter((m) => m.stage === 'group');
      const { finalGroup, finalMatches, status } =
        generateKingOfBeachFinalStage(
          category.groups,
          category.entries,
          groupMatches,
        );

      category.groups = [
        ...category.groups.filter((g) => g.stage !== 'final_group'),
        finalGroup,
      ];
      category.matches = [
        ...category.matches.filter((m) => m.stage !== 'final_group'),
        ...finalMatches,
      ];
      category.status = status;
      category.markModified('groups');
      category.markModified('matches');
      await category.save();
      return this.serializeCategory(category);
    }

    if (category.status !== TournamentStatus.GROUPS) {
      throw new BadRequestException(
        'O mata-mata só pode ser sorteado após a conclusão da Fase de Grupos.',
      );
    }

    const groupMatches = category.matches.filter((m) => m.stage === 'group');
    const { matches: knockoutMatches, status } = generateDoublesKnockout(
      category.groups,
      category.entries,
      groupMatches,
    );

    category.matches = [...groupMatches, ...knockoutMatches];
    category.status = status;
    category.markModified('matches');
    await category.save();

    return this.serializeCategory(category);
  }

  async resetPhase(categoryId: string) {
    const category = await this.findCategoryById(categoryId);
    if (category.status === TournamentStatus.REGISTRATION) {
      throw new BadRequestException(
        'Esta categoria já está na fase inicial de inscrições.',
      );
    }

    if (category.format === TournamentFormat.KING_OF_THE_BEACH) {
      const hasFirstPhaseGroups = category.groups.some(
        (g) => g.stage === 'group',
      );
      if (
        (category.status === TournamentStatus.FINAL_GROUP ||
          category.status === TournamentStatus.COMPLETED) &&
        hasFirstPhaseGroups
      ) {
        category.groups = category.groups.filter(
          (g) => g.stage !== 'final_group',
        );
        category.matches = category.matches.filter(
          (m) => m.stage !== 'final_group',
        );
        category.status = TournamentStatus.GROUPS;
      } else {
        category.groups = [];
        category.matches = [];
        category.status = TournamentStatus.REGISTRATION;
      }
    } else if (
      category.status === TournamentStatus.KNOCKOUT ||
      category.status === TournamentStatus.COMPLETED
    ) {
      category.matches = category.matches.filter((m) => m.stage === 'group');
      category.status = TournamentStatus.GROUPS;
    } else {
      category.groups = [];
      category.matches = [];
      category.status = TournamentStatus.REGISTRATION;
    }

    category.markModified('groups');
    category.markModified('matches');
    await category.save();
    return this.serializeCategory(category);
  }

  async updateMatchScore(
    categoryId: string,
    matchId: string,
    dto: UpdateMatchScoreDto,
  ) {
    const category = await this.findCategoryById(categoryId);
    const matchIndex = category.matches.findIndex((m) => m.id === matchId);
    if (matchIndex === -1) {
      throw new NotFoundException('Jogo não encontrado nesta categoria.');
    }

    const match = category.matches[matchIndex];
    if (match.isBye) {
      throw new BadRequestException(
        'Este confronto é um BYE automático e não possui placar editável.',
      );
    }

    if (
      match.sideAEntryIds.length === 0 ||
      match.sideBEntryIds.length === 0
    ) {
      throw new BadRequestException(
        'Aguarde a definição das duas duplas deste confronto antes de lançar o placar.',
      );
    }

    if (
      category.format !== TournamentFormat.KING_OF_THE_BEACH &&
      match.stage === 'group' &&
      category.status !== TournamentStatus.GROUPS
    ) {
      throw new BadRequestException(
        'Não é possível alterar placares da fase de grupos após o sorteio do mata-mata. Volte a fase primeiro se precisar corrigir.',
      );
    }

    if (
      category.format === TournamentFormat.KING_OF_THE_BEACH &&
      match.stage === 'group' &&
      (category.status === TournamentStatus.FINAL_GROUP ||
        category.status === TournamentStatus.COMPLETED)
    ) {
      throw new BadRequestException(
        'Não é possível alterar placares da 1ª fase após o sorteio da Fase Final. Volte a fase primeiro se precisar corrigir.',
      );
    }

    if (dto.mode === 'point') {
      if (!dto.side || (dto.delta !== 1 && dto.delta !== -1)) {
        throw new BadRequestException(
          'Informe o lado (A ou B) e a variação de pontos (1 ou -1).',
        );
      }
      const next = applyPointDelta(
        match.sets,
        dto.side,
        dto.delta,
        category.pointsToWin,
        category.setsToWin,
      );
      match.sets = next.sets;
      match.status = next.status;
      match.winnerSide = next.winnerSide;
    } else if (dto.mode === 'final') {
      const next = validateAndApplyFinalSets(
        dto.sets ?? [],
        category.pointsToWin,
        category.setsToWin,
      );
      match.sets = next.sets;
      match.status = next.status;
      match.winnerSide = next.winnerSide;
    } else {
      match.sets = [];
      match.status = 'pending' as TournamentMatch['status'];
      match.winnerSide = null;
    }

    if (match.groupId) {
      const group = category.groups.find((g) => g.id === match.groupId);
      if (group && group.tieBreakOrder.length > 0) {
        group.tieBreakOrder = [];
        category.markModified('groups');
      }
    }

    if (match.stage === 'knockout') {
      category.matches = propagateKnockoutResult(category.matches, match);
    }

    const standingsByGroup = category.groups.map((g) =>
      computeGroupStandings(g, category.entries, category.matches),
    );

    if (
      isCategoryReadyToComplete(
        category.format,
        category.status,
        category.matches,
        standingsByGroup,
      )
    ) {
      category.status = TournamentStatus.COMPLETED;
    } else if (category.status === TournamentStatus.COMPLETED) {
      category.status =
        category.format === TournamentFormat.KING_OF_THE_BEACH
          ? TournamentStatus.FINAL_GROUP
          : TournamentStatus.KNOCKOUT;
    }

    category.markModified('matches');
    await category.save();

    return this.serializeCategory(category);
  }

  // --- Tournament Guests (Admin only) ---

  async listGuests() {
    const guests = await this.guestModel.find().sort({ name: 1 }).exec();
    return guests.map((g) => ({
      _id: g._id.toString(),
      name: g.name,
      phone: g.phone,
      level: g.level,
      gender: g.gender,
    }));
  }

  async createGuest(dto: CreateGuestDto) {
    const created = await new this.guestModel({
      name: dto.name.trim(),
      phone: dto.phone.trim(),
      level: dto.level,
      gender: dto.gender,
    }).save();

    return {
      _id: created._id.toString(),
      name: created.name,
      phone: created.phone,
      level: created.level,
      gender: created.gender,
    };
  }

  async updateGuest(id: string, dto: UpdateGuestDto) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do convidado inválido.');
    }
    const guest = await this.guestModel.findById(id).exec();
    if (!guest) {
      throw new NotFoundException('Convidado não encontrado.');
    }

    const categories = await this.categoryModel
      .find({
        'entries.players': {
          $elemMatch: { source: TournamentPlayerSource.GUEST, refId: id },
        },
      })
      .exec();

    if (
      dto.gender !== undefined &&
      dto.gender !== guest.gender &&
      categories.length > 0
    ) {
      throw new BadRequestException(
        'Não é possível alterar o sexo de um convidado já inscrito em uma categoria. Remova a inscrição primeiro.',
      );
    }

    if (dto.name !== undefined) guest.name = dto.name.trim();
    if (dto.phone !== undefined) guest.phone = dto.phone.trim();
    if (dto.level !== undefined) guest.level = dto.level;
    if (dto.gender !== undefined) guest.gender = dto.gender;

    await guest.save();

    for (const cat of categories) {
      let dirty = false;
      for (const entry of cat.entries) {
        let entryUpdated = false;
        for (const player of entry.players) {
          if (
            player.source === TournamentPlayerSource.GUEST &&
            player.refId === id
          ) {
            player.name = guest.name;
            player.level = guest.level;
            player.gender = guest.gender;
            entryUpdated = true;
            dirty = true;
          }
        }
        if (entryUpdated) {
          entry.displayName = entry.players.map((p) => p.name).join(' / ');
        }
      }
      if (dirty) {
        cat.markModified('entries');
        await cat.save();
      }
    }

    return {
      _id: guest._id.toString(),
      name: guest.name,
      phone: guest.phone,
      level: guest.level,
      gender: guest.gender,
    };
  }

  async removeGuest(id: string) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do convidado inválido.');
    }
    const guest = await this.guestModel.findById(id).exec();
    if (!guest) {
      throw new NotFoundException('Convidado não encontrado.');
    }

    const inUse = await this.categoryModel
      .findOne({
        'entries.players': {
          $elemMatch: { source: TournamentPlayerSource.GUEST, refId: id },
        },
      })
      .select('name')
      .lean()
      .exec();

    if (inUse) {
      throw new BadRequestException(
        `Este convidado está inscrito em "${inUse.name}". Remova a inscrição da categoria antes de excluí-lo.`,
      );
    }

    await this.guestModel.deleteOne({ _id: guest._id }).exec();
    return { deleted: true, id };
  }

  // --- Helpers ---

  private async findCategoryById(
    categoryId: string,
  ): Promise<TournamentCategoryDocument> {
    if (!isValidObjectId(categoryId)) {
      throw new BadRequestException('ID da categoria inválido.');
    }
    const category = await this.categoryModel.findById(categoryId).exec();
    if (!category) {
      throw new NotFoundException('Categoria do torneio não encontrada.');
    }
    return category;
  }

  private toStudentPlayerRef(student: StudentDocument): TournamentPlayerRef {
    if (
      student.gender !== StudentGender.MASCULINO &&
      student.gender !== StudentGender.FEMININO
    ) {
      throw new BadRequestException(
        `O aluno "${student.name}" ainda não possui sexo cadastrado. Atualize o campo Sexo no perfil antes de realizar a inscrição.`,
      );
    }

    return {
      source: TournamentPlayerSource.STUDENT,
      refId: student._id.toString(),
      name: student.name,
      gender: student.gender,
      level: student.level ?? StudentLevel.INICIANTE,
    };
  }

  private validatePlayersForCategory(
    category: TournamentCategoryDocument,
    players: readonly TournamentPlayerRef[],
  ): void {
    const keys = players.map((p) => `${p.source}:${p.refId}`);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException(
        'Não é possível selecionar o mesmo participante duas vezes na mesma dupla.',
      );
    }

    if (category.format === TournamentFormat.KING_OF_THE_BEACH) {
      if (players.length !== 1) {
        throw new BadRequestException(
          'A inscrição no Rei da Praia é individual (1 participante).',
        );
      }
      if (players[0].gender !== StudentGender.MASCULINO) {
        throw new BadRequestException(
          'Esta categoria do Rei da Praia é exclusiva para participantes do sexo Masculino.',
        );
      }
    } else if (category.format === TournamentFormat.DOUBLES_MALE) {
      if (players.length !== 2) {
        throw new BadRequestException(
          'As categorias de duplas exigem exatamente 2 participantes.',
        );
      }
      if (players.some((p) => p.gender !== StudentGender.MASCULINO)) {
        throw new BadRequestException(
          'A categoria Duplas Masculinas aceita apenas participantes do sexo Masculino.',
        );
      }
    } else if (category.format === TournamentFormat.DOUBLES_MIXED) {
      if (players.length !== 2) {
        throw new BadRequestException(
          'As categorias de duplas exigem exatamente 2 participantes.',
        );
      }
      const hasMale = players.some(
        (p) => p.gender === StudentGender.MASCULINO,
      );
      const hasFemale = players.some(
        (p) => p.gender === StudentGender.FEMININO,
      );
      if (!hasMale || !hasFemale) {
        throw new BadRequestException(
          'Duplas Mistas exigem obrigatoriamente um participante do sexo Masculino e um do sexo Feminino.',
        );
      }
    }

    // Ensure no player is already enrolled in this same category
    const enrolledKeys = new Set(
      category.entries.flatMap((entry) =>
        entry.players.map((p) => `${p.source}:${p.refId}`),
      ),
    );
    for (const player of players) {
      if (enrolledKeys.has(`${player.source}:${player.refId}`)) {
        throw new BadRequestException(
          `"${player.name}" já está inscrito(a) nesta categoria.`,
        );
      }
    }
  }

  private serializeCategory(
    category: TournamentCategoryDocument,
    currentUser?: AuthJwtPayload,
  ) {
    const standingsByGroup: GroupStandingsResult[] = category.groups.map(
      (group) =>
        computeGroupStandings(group, category.entries, category.matches),
    );

    const podium = computePodium(
      category.format,
      category.status,
      category.entries,
      category.matches,
      standingsByGroup,
    );

    const hasScoredMatches = category.matches.some(
      (m) => !m.isBye && (m.status !== 'pending' || m.sets.length > 0),
    );

    const canDrawGroups =
      category.status === TournamentStatus.REGISTRATION &&
      category.entries.length >= 4 &&
      (category.format !== TournamentFormat.KING_OF_THE_BEACH ||
        category.entries.length <= 8);

    const firstStageStandings =
      category.format === TournamentFormat.KING_OF_THE_BEACH
        ? standingsByGroup.filter((s) => s.stage === 'group')
        : standingsByGroup;

    const canDrawNextPhase =
      category.status === TournamentStatus.GROUPS &&
      firstStageStandings.length > 0 &&
      firstStageStandings.every(
        (gs) => gs.allMatchesCompleted && !gs.needsTieBreakDraw,
      );

    const currentStudentId = currentUser?.studentId ?? null;

    return {
      _id: category._id.toString(),
      slug: category.slug,
      name: category.name,
      categoryLabel: category.categoryLabel,
      format: category.format,
      date: category.date,
      maxEntries: category.maxEntries,
      pointsToWin: category.pointsToWin,
      setsToWin: category.setsToWin,
      registrationOpen: category.registrationOpen,
      status: category.status,
      displayOrder: category.displayOrder,
      entries: category.entries.map((entry) => ({
        id: entry.id,
        displayName: entry.displayName,
        players: entry.players.map((p) => ({
          source: p.source,
          refId: p.refId,
          name: p.name,
          gender: p.gender,
          level: p.level,
        })),
        createdAt: entry.createdAt,
        isMine: Boolean(
          currentStudentId &&
            entry.players.some(
              (p) =>
                p.source === TournamentPlayerSource.STUDENT &&
                p.refId === currentStudentId,
            ),
        ),
      })),
      groups: category.groups.map((g) => ({
        id: g.id,
        name: g.name,
        stage: g.stage,
        entryIds: g.entryIds,
        tieBreakOrder: g.tieBreakOrder ?? [],
      })),
      matches: category.matches.map((m) => ({
        id: m.id,
        stage: m.stage,
        series: m.series,
        round: m.round,
        groupId: m.groupId,
        matchNumber: m.matchNumber,
        courtNumber: m.courtNumber ?? null,
        scheduleSlot: m.scheduleSlot ?? null,
        label: m.label,
        sideAEntryIds: m.sideAEntryIds,
        sideBEntryIds: m.sideBEntryIds,
        isBye: m.isBye,
        sets: m.sets.map((s) => ({ scoreA: s.scoreA, scoreB: s.scoreB })),
        status: m.status,
        winnerSide: m.winnerSide,
        nextMatchId: m.nextMatchId,
        nextMatchSlot: m.nextMatchSlot,
        loserNextMatchId: m.loserNextMatchId,
        loserNextMatchSlot: m.loserNextMatchSlot,
      })),
      standingsByGroup,
      podium,
      hasScoredMatches,
      canDrawGroups,
      canDrawNextPhase,
      canResetPhase: category.status !== TournamentStatus.REGISTRATION,
    };
  }
}
