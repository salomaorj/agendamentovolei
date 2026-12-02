import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { BookingsService } from './bookings.service.js';
import {
  Booking,
  BookingStatus,
  MAX_STUDENTS_PER_CLASS,
} from './schemas/booking.schema.js';
import { Court, CourtStatus } from '../courts/schemas/court.schema.js';
import { Student } from '../students/schemas/student.schema.js';

describe('BookingsService', () => {
  let service: BookingsService;

  const courtId = new Types.ObjectId();
  const studentId = new Types.ObjectId();
  const bookingId = new Types.ObjectId();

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
    active: true,
  };

  const mockCourtModel = {
    findById: vi.fn(),
    find: vi.fn(),
  };

  const mockStudentModel = {
    find: vi.fn(),
    findById: vi.fn(),
    countDocuments: vi.fn(),
  };

  const mockBookingModel = {
    findOne: vi.fn(),
    findById: vi.fn(),
    find: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
        { provide: getModelToken(Student.name), useValue: mockStudentModel },
      ],
    }).compile();

    service = module.get<BookingsService>(BookingsService);
  });

  it('deve rejeitar aula em quadra em manutenção', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        ...mockCourt,
        status: CourtStatus.MAINTENANCE,
      }),
    });
    mockStudentModel.find.mockReturnValue({
      exec: vi.fn().mockResolvedValue([mockStudent]),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        studentIds: [studentId.toString()],
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar aula que não seja de hora em hora (ex: 08:30 ou duração de 2h)', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '08:30',
        endTime: '09:30',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '10:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar aula com mais de 16 alunos', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    const seventeenIds = Array.from(
      { length: MAX_STUDENTS_PER_CLASS + 1 },
      () => new Types.ObjectId().toString(),
    );

    await expect(
      service.create({
        courtId: courtId.toString(),
        studentIds: seventeenIds,
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar aula fora do horário de funcionamento da quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '22:00',
        endTime: '23:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar aula com conflito de horário na mesma quadra', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    mockBookingModel.findOne.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          startTime: '08:00',
          endTime: '09:00',
          status: BookingStatus.CONFIRMED,
          court: mockCourt,
        }),
      }),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve rejeitar aluno inscrito simultaneamente em outra aula no mesmo horário', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockStudentModel.find.mockReturnValue({
      exec: vi.fn().mockResolvedValue([mockStudent]),
    });
    mockBookingModel.findOne.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(null),
      }),
    });
    mockBookingModel.find.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              startTime: '08:00',
              endTime: '09:00',
              court: { name: 'Quadra 2' },
              students: [mockStudent],
            },
          ]),
        }),
      }),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        studentIds: [studentId.toString()],
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve encerrar o check-in quando a aula já estiver com 16 alunos', async () => {
    const sixteenStudents = Array.from(
      { length: MAX_STUDENTS_PER_CLASS },
      () => new Types.ObjectId(),
    );

    mockBookingModel.findById.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: bookingId,
          court: mockCourt,
          date: '2026-12-05',
          startTime: '08:00',
          endTime: '09:00',
          status: BookingStatus.CONFIRMED,
          students: sixteenStudents,
          maxStudents: MAX_STUDENTS_PER_CLASS,
        }),
      }),
    });
    mockStudentModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });

    await expect(
      service.checkIn(bookingId.toString(), studentId.toString()),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve impedir check-in em aula cancelada por chuva ou falta de alunos', async () => {
    mockBookingModel.findById.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: bookingId,
          court: mockCourt,
          date: '2026-12-05',
          startTime: '08:00',
          endTime: '09:00',
          status: BookingStatus.CANCELLED,
          cancellationReason: 'Chuva / condições climáticas',
          students: [],
          maxStudents: MAX_STUDENTS_PER_CLASS,
        }),
      }),
    });
    mockStudentModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });

    await expect(
      service.checkIn(bookingId.toString(), studentId.toString()),
    ).rejects.toThrow(BadRequestException);
  });
});
