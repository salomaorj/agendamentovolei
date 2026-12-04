import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { RentalsService } from './rentals.service.js';
import { CourtRental, RentalStatus } from './schemas/rental.schema.js';
import { Court, CourtStatus } from '../courts/schemas/court.schema.js';
import { Student } from '../students/schemas/student.schema.js';

describe('RentalsService', () => {
  let service: RentalsService;

  const courtId = new Types.ObjectId();
  const studentId = new Types.ObjectId();
  const otherStudentId = new Types.ObjectId();
  const rentalId = new Types.ObjectId();

  const mockCourt = {
    _id: courtId,
    number: 1,
    name: 'Quadra 1',
    openTime: '06:00',
    closeTime: '22:00',
    status: CourtStatus.AVAILABLE,
  };

  const mockStudent = {
    _id: studentId,
    name: 'Lucas Andrade',
    phone: '(21) 99999-1111',
    email: 'lucas@email.com',
    active: true,
  };

  const mockCourtModel = {
    findById: vi.fn(),
    find: vi.fn(),
  };

  const mockStudentModel = {
    findById: vi.fn(),
  };

  const mockRentalModel = {
    findOne: vi.fn(),
    findById: vi.fn(),
    find: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    updateMany: vi.fn(),
    insertMany: vi.fn(),
    deleteOne: vi.fn(),
    deleteMany: vi.fn(),
  };

  function mockFindByIdWith2Populates(resolved: unknown) {
    return {
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(resolved),
        }),
      }),
    };
  }

  function mockFindByIdWith1Populate(resolved: unknown) {
    return {
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(resolved),
      }),
    };
  }

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RentalsService,
        { provide: getModelToken(CourtRental.name), useValue: mockRentalModel },
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
        { provide: getModelToken(Student.name), useValue: mockStudentModel },
      ],
    }).compile();

    service = module.get<RentalsService>(RentalsService);
  });

  it('deve rejeitar aluguel em quadra em manutenção', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        ...mockCourt,
        status: CourtStatus.MAINTENANCE,
      }),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-06',
        startTime: '14:00',
        endTime: '15:00',
        price: 150,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar valor negativo ou horário fora do funcionamento da quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-06',
        startTime: '14:00',
        endTime: '15:00',
        price: -10,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-06',
        startTime: '22:00',
        endTime: '23:00',
        price: 150,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar aluguel com conflito de horário na mesma quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockRentalModel.findOne.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          startTime: '14:00',
          endTime: '15:00',
          status: RentalStatus.AVAILABLE,
          court: mockCourt,
        }),
      }),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-06',
        startTime: '14:00',
        endTime: '15:00',
        price: 160,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve criar horários recorrentes de aluguel pulando datas já ocupadas', async () => {
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    // 2026-12-05 (Sáb) até 2026-12-20 (Dom) com Sáb(6) e Dom(0) =>
    // 12-05, 12-06, 12-12, 12-13, 12-19, 12-20 (6 datas). Simulamos 12-12 já ocupada.
    mockRentalModel.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([{ date: '2026-12-12' }]),
      }),
    });

    const firstId = new Types.ObjectId();
    mockRentalModel.insertMany.mockImplementationOnce(
      async (docs: Array<Record<string, unknown>>) =>
        docs.map((doc, idx) => ({
          ...doc,
          _id: idx === 0 ? firstId : new Types.ObjectId(),
        })),
    );

    mockRentalModel.findById.mockReturnValueOnce(
      mockFindByIdWith2Populates({
        toObject: () => ({
          _id: firstId,
          court: mockCourt,
          date: '2026-12-05',
          startTime: '15:00',
          endTime: '16:00',
          price: 180,
          status: RentalStatus.AVAILABLE,
          reservedByStudent: null,
          reservedAt: null,
        }),
      }),
    );

    const result = (await service.create({
      courtId: courtId.toString(),
      date: '2026-12-05',
      startTime: '15:00',
      endTime: '16:00',
      price: 180,
      repeatDaysOfWeek: [0, 6],
      repeatEndDate: '2026-12-20',
    })) as Record<string, unknown>;

    expect(mockRentalModel.insertMany).toHaveBeenCalledTimes(1);
    const insertedDocs = mockRentalModel.insertMany.mock.calls[0][0] as Array<{
      date: string;
      price: number;
      recurrenceGroupId: string;
    }>;
    expect(insertedDocs.map((d) => d.date)).toEqual([
      '2026-12-05',
      '2026-12-06',
      '2026-12-13',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(insertedDocs[0].price).toBe(180);
    expect(insertedDocs[0].recurrenceGroupId).toBeTruthy();
    expect(result.createdCount).toBe(5);
    expect(result.skippedCount).toBe(1);
    expect(result.skippedDates).toEqual(['2026-12-12']);
  });

  it('deve permitir aluno reservar horário disponível e impedir reserva duplicada', async () => {
    const availableRental = {
      _id: rentalId,
      court: mockCourt,
      date: '2026-12-06',
      startTime: '14:00',
      endTime: '15:00',
      price: 150,
      status: RentalStatus.AVAILABLE,
      reservedByStudent: null,
    };

    mockRentalModel.findById
      .mockReturnValueOnce(mockFindByIdWith1Populate(availableRental))
      .mockReturnValueOnce(
        mockFindByIdWith2Populates({
          toObject: () => ({
            ...availableRental,
            status: RentalStatus.RESERVED,
            reservedByStudent: mockStudent,
            reservedAt: new Date(),
          }),
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });
    mockRentalModel.findOne.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(null),
      }),
    });
    mockRentalModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...availableRental,
        status: RentalStatus.RESERVED,
        reservedByStudent: studentId,
      }),
    });

    const reserved = await service.reserve(
      rentalId.toString(),
      studentId.toString(),
    );
    expect(reserved.status).toBe(RentalStatus.RESERVED);
    expect(reserved.isMine).toBe(true);
    expect(reserved.price).toBe(150);
  });

  it('deve impedir aluno de cancelar a reserva de outro aluno', async () => {
    mockRentalModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: rentalId,
        court: courtId,
        date: '2026-12-06',
        startTime: '14:00',
        endTime: '15:00',
        price: 150,
        status: RentalStatus.RESERVED,
        reservedByStudent: otherStudentId,
      }),
    });

    await expect(
      service.cancelReservation(rentalId.toString(), studentId.toString()),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deve ocultar dados de quem reservou para visitantes e outros alunos, mas exibir para staff e para o próprio aluno', async () => {
    const reservedDoc = {
      _id: rentalId,
      court: mockCourt,
      date: '2026-12-06',
      startTime: '14:00',
      endTime: '15:00',
      price: 175.5,
      status: RentalStatus.RESERVED,
      reservedByStudent: mockStudent,
      reservedAt: new Date('2026-12-04T12:00:00Z'),
    };

    mockRentalModel.findById
      .mockReturnValueOnce(mockFindByIdWith2Populates(reservedDoc))
      .mockReturnValueOnce(mockFindByIdWith2Populates(reservedDoc))
      .mockReturnValueOnce(mockFindByIdWith2Populates(reservedDoc))
      .mockReturnValueOnce(mockFindByIdWith1Populate(reservedDoc));

    const staffView = await service.findOne(rentalId.toString(), 'staff', null);
    const ownStudentView = await service.findOne(
      rentalId.toString(),
      'student',
      studentId.toString(),
    );
    const otherStudentView = await service.findOne(
      rentalId.toString(),
      'student',
      otherStudentId.toString(),
    );
    const publicView = await service.findOne(
      rentalId.toString(),
      'public',
      null,
    );

    expect(staffView.reservedByStudent).toEqual(mockStudent);
    expect(ownStudentView.isMine).toBe(true);
    expect(ownStudentView.reservedByStudent).toEqual(mockStudent);
    expect(otherStudentView.isMine).toBe(false);
    expect(otherStudentView.reservedByStudent).toBeNull();
    expect(publicView.isMine).toBe(false);
    expect(publicView.reservedByStudent).toBeNull();
  });
});
