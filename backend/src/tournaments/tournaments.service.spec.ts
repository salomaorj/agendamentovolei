import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { TournamentsService } from './tournaments.service.js';
import {
  TournamentCategory,
  TournamentFormat,
  TournamentPlayerSource,
  TournamentStatus,
} from './schemas/tournament-category.schema.js';
import { TournamentGuest } from './schemas/tournament-guest.schema.js';
import {
  Student,
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import { UserRole } from '../auth/schemas/user.schema.js';

describe('TournamentsService', () => {
  let service: TournamentsService;

  const mockCategoryModel = {
    find: vi.fn(),
    findById: vi.fn(),
    findOne: vi.fn(),
    updateOne: vi.fn(),
  };

  const mockGuestModel = {
    find: vi.fn(),
    findById: vi.fn(),
    deleteOne: vi.fn(),
  };

  const mockStudentModel = {
    find: vi.fn(),
    findById: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TournamentsService,
        {
          provide: getModelToken(TournamentCategory.name),
          useValue: mockCategoryModel,
        },
        {
          provide: getModelToken(TournamentGuest.name),
          useValue: mockGuestModel,
        },
        { provide: getModelToken(Student.name), useValue: mockStudentModel },
      ],
    }).compile();

    service = module.get<TournamentsService>(TournamentsService);
  });

  function makeCategoryDoc(overrides: Record<string, unknown> = {}) {
    return {
      _id: new Types.ObjectId(),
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
      entries: [] as unknown[],
      groups: [] as unknown[],
      matches: [] as unknown[],
      markModified: vi.fn(),
      save: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  it('exige 1 Masculino + 1 Feminino em Duplas Mistas e bloqueia 2 do mesmo sexo', async () => {
    const category = makeCategoryDoc({ format: TournamentFormat.DOUBLES_MIXED });
    const maleAId = new Types.ObjectId();
    const maleBId = new Types.ObjectId();

    mockCategoryModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(category),
    });
    mockStudentModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: maleAId,
          name: 'Lucas',
          gender: StudentGender.MASCULINO,
          level: StudentLevel.INICIANTE,
          active: true,
        }),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: maleBId,
          name: 'Pedro',
          gender: StudentGender.MASCULINO,
          level: StudentLevel.INICIANTE,
          active: true,
        }),
      });

    await expect(
      service.selfEnroll(
        category._id.toString(),
        'user-1',
        maleAId.toString(),
        { partnerStudentId: maleBId.toString() },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('bloqueia aluna feminina em Duplas Masculinas e Rei da Praia Masculino', async () => {
    const femaleId = new Types.ObjectId();
    const maleId = new Types.ObjectId();

    const maleCat = makeCategoryDoc({ format: TournamentFormat.DOUBLES_MALE });
    mockCategoryModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(maleCat),
    });
    mockStudentModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: femaleId,
          name: 'Ana',
          gender: StudentGender.FEMININO,
          level: StudentLevel.INTERMEDIARIO,
          active: true,
        }),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: maleId,
          name: 'Lucas',
          gender: StudentGender.MASCULINO,
          level: StudentLevel.INTERMEDIARIO,
          active: true,
        }),
      });

    await expect(
      service.selfEnroll(
        maleCat._id.toString(),
        'user-f',
        femaleId.toString(),
        { partnerStudentId: maleId.toString() },
      ),
    ).rejects.toThrow(BadRequestException);

    const kobCat = makeCategoryDoc({
      format: TournamentFormat.KING_OF_THE_BEACH,
      maxEntries: 8,
    });
    mockCategoryModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(kobCat),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: femaleId,
        name: 'Ana',
        gender: StudentGender.FEMININO,
        level: StudentLevel.INTERMEDIARIO,
        active: true,
      }),
    });

    await expect(
      service.selfEnroll(
        kobCat._id.toString(),
        'user-f',
        femaleId.toString(),
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('permite inscrição em Dupla Mista válida e impede duplicidade na mesma categoria', async () => {
    const maleId = new Types.ObjectId();
    const femaleId = new Types.ObjectId();
    const category = makeCategoryDoc({ format: TournamentFormat.DOUBLES_MIXED });

    mockCategoryModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(category) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(category) });

    mockStudentModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: maleId,
          name: 'Lucas',
          gender: StudentGender.MASCULINO,
          level: StudentLevel.INTERMEDIARIO,
          active: true,
        }),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: femaleId,
          name: 'Camila',
          gender: StudentGender.FEMININO,
          level: StudentLevel.INICIANTE,
          active: true,
        }),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: maleId,
          name: 'Lucas',
          gender: StudentGender.MASCULINO,
          level: StudentLevel.INTERMEDIARIO,
          active: true,
        }),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          name: 'Juliana',
          gender: StudentGender.FEMININO,
          level: StudentLevel.INICIANTE,
          active: true,
        }),
      });

    const res = await service.selfEnroll(
      category._id.toString(),
      'user-m',
      maleId.toString(),
      { partnerStudentId: femaleId.toString() },
    );

    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].isMine).toBe(true);
    expect(category.save).toHaveBeenCalledTimes(1);

    await expect(
      service.selfEnroll(
        category._id.toString(),
        'user-m',
        maleId.toString(),
        { partnerStudentId: new Types.ObjectId().toString() },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('bloqueia inscrição de aluno que ainda não possui sexo cadastrado', async () => {
    const studentId = new Types.ObjectId();
    const kobCat = makeCategoryDoc({
      format: TournamentFormat.KING_OF_THE_BEACH,
      maxEntries: 8,
    });
    mockCategoryModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(kobCat),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: studentId,
        name: 'Aluno Legado',
        gender: null,
        level: StudentLevel.INTERMEDIARIO,
        active: true,
      }),
    });

    await expect(
      service.selfEnroll(
        kobCat._id.toString(),
        'user-1',
        studentId.toString(),
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('nunca expõe telefone/e-mail na listagem de categorias e bloqueia alteração de pontuação após placar lançado', async () => {
    const category = makeCategoryDoc({
      entries: [
        {
          id: 'entry-1',
          displayName: 'Lucas / Convidada',
          players: [
            {
              source: TournamentPlayerSource.STUDENT,
              refId: 's1',
              name: 'Lucas',
              gender: StudentGender.MASCULINO,
              level: StudentLevel.INTERMEDIARIO,
              phone: '21999999999',
              email: 'lucas@secret.com',
            },
          ],
          registeredByUserId: 'secret-user-id',
          createdAt: new Date(),
        },
      ],
      matches: [
        {
          id: 'm1',
          stage: 'group',
          series: null,
          round: 'group',
          groupId: 'group-A',
          matchNumber: 1,
          label: 'Jogo 1',
          sideAEntryIds: ['entry-1'],
          sideBEntryIds: ['entry-2'],
          isBye: false,
          sets: [{ scoreA: 10, scoreB: 8 }],
          status: 'in_progress',
          winnerSide: null,
          nextMatchId: null,
          nextMatchSlot: null,
          loserNextMatchId: null,
          loserNextMatchSlot: null,
        },
      ],
    });

    mockCategoryModel.find.mockReturnValueOnce({
      sort: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([category]),
      }),
    });

    const list = await service.listCategories({
      sub: 'u1',
      email: 'a@b.com',
      name: 'Visitante',
      role: UserRole.STUDENT,
      studentId: 's1',
    });

    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain('21999999999');
    expect(serialized).not.toContain('lucas@secret.com');
    expect(serialized).not.toContain('secret-user-id');

    mockCategoryModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(category),
    });

    await expect(
      service.updateCategoryConfig(category._id.toString(), {
        pointsToWin: 21,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
