import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { BookingsService } from './bookings.service.js';
import {
  Booking,
  BookingStatus,
  ClassLevel,
  MAX_STUDENTS_PER_CLASS,
} from './schemas/booking.schema.js';
import { Court, CourtStatus } from '../courts/schemas/court.schema.js';
import { Student } from '../students/schemas/student.schema.js';
import { MailService } from '../mail/mail.service.js';

describe('BookingsService', () => {
  let service: BookingsService;

  const courtId = new Types.ObjectId();
  const studentId = new Types.ObjectId();
  const waitlistFirstId = new Types.ObjectId();
  const waitlistSecondId = new Types.ObjectId();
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
    email: 'lucas@email.com',
    active: true,
  };

  const mockWaitlistFirst = {
    _id: waitlistFirstId,
    name: 'Camila Ferreira',
    email: 'camila@email.com',
    active: true,
  };

  const mockWaitlistSecond = {
    _id: waitlistSecondId,
    name: 'Rafael Mendes',
    email: 'rafael@email.com',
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

  const mockMailService = {
    notifyClassCancelled: vi.fn().mockResolvedValue(undefined),
    notifyStudentsRemoved: vi.fn().mockResolvedValue(undefined),
    notifyPromotedFromWaitlist: vi.fn().mockResolvedValue(undefined),
  };

  function mockFindByIdWith3Populates(resolved: unknown) {
    return {
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          populate: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue(resolved),
          }),
        }),
      }),
    };
  }

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
        { provide: getModelToken(Student.name), useValue: mockStudentModel },
        { provide: MailService, useValue: mockMailService },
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

  it('deve recusar entrada na fila de espera quando ainda existem vagas disponíveis', async () => {
    mockBookingModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        _id: bookingId,
        court: courtId,
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
        status: BookingStatus.CONFIRMED,
        students: [new Types.ObjectId()],
        waitlist: [],
        maxStudents: MAX_STUDENTS_PER_CLASS,
      }),
    });
    mockStudentModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockWaitlistFirst),
    });

    await expect(
      service.joinWaitlist(bookingId.toString(), waitlistFirstId.toString()),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve promover automaticamente o 1º da fila (por ordem de chegada), enviar e-mail e registrar histórico ao aluno sair da aula', async () => {
    const otherFifteen = Array.from({ length: 15 }, () => new Types.ObjectId());
    const bookingWithFullClass = {
      _id: bookingId,
      court: mockCourt,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      status: BookingStatus.CONFIRMED,
      students: [studentId, ...otherFifteen],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
    };

    const bookingAfterPull = {
      _id: bookingId,
      court: mockCourt,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      status: BookingStatus.CONFIRMED,
      students: [...otherFifteen], // now 15 students -> 1 open spot
      waitlist: [
        // Intentionally reversed order in DB to verify sorting by joinedAt ascending!
        { student: waitlistSecondId, joinedAt: new Date('2026-12-02T10:15:00Z') },
        { student: waitlistFirstId, joinedAt: new Date('2026-12-02T10:05:00Z') },
      ],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      save: vi.fn().mockResolvedValue(undefined),
    };

    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(bookingWithFullClass),
      })
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(bookingAfterPull),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...bookingAfterPull,
          students: [...otherFifteen, mockWaitlistFirst],
          waitlist: [
            {
              student: mockWaitlistSecond,
              joinedAt: new Date('2026-12-02T10:15:00Z'),
            },
          ],
          withdrawalHistory: [
            {
              student: studentId,
              studentName: 'Lucas Andrade',
              removedAt: new Date(),
              removedBy: 'self',
              promotedStudentName: 'Camila Ferreira',
            },
          ],
        }),
      );

    mockStudentModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(mockStudent) })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(mockWaitlistFirst),
      });

    mockBookingModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockBookingModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const result = await service.checkOut(
      bookingId.toString(),
      studentId.toString(),
    );

    // 1st applicant (Camila Ferreira, 10:05) must be promoted ahead of Rafael Mendes (10:15)
    expect(bookingAfterPull.students).toContain(waitlistFirstId);
    expect(bookingAfterPull.waitlist).toHaveLength(1);
    expect(bookingAfterPull.waitlist[0].student).toEqual(waitlistSecondId);
    expect(mockMailService.notifyPromotedFromWaitlist).toHaveBeenCalledWith(
      expect.objectContaining({
        courtName: 'Quadra 1',
        student: { name: 'Camila Ferreira', email: 'camila@email.com' },
      }),
    );

    // Withdrawal history must have been pushed with removedBy: 'self' and promotedStudentName
    expect(mockBookingModel.updateOne).toHaveBeenCalledWith(
      { _id: bookingId },
      expect.objectContaining({
        $push: {
          withdrawalHistory: expect.objectContaining({
            studentName: 'Lucas Andrade',
            removedBy: 'self',
            promotedStudentName: 'Camila Ferreira',
          }),
        },
      }),
    );

    // Returned student view must NEVER expose withdrawalHistory
    expect(result.withdrawalHistory).toBeUndefined();
  });

  it('deve exibir withdrawalHistory apenas para admin e coach, ocultando de student e public', async () => {
    const bookingDoc = {
      _id: bookingId,
      court: mockCourt,
      students: [mockStudent],
      waitlist: [
        { student: mockWaitlistFirst, joinedAt: new Date('2026-12-02T10:05:00Z') },
      ],
      withdrawalHistory: [
        {
          student: waitlistSecondId,
          studentName: 'Rafael Mendes',
          removedAt: new Date('2026-12-02T11:00:00Z'),
          removedBy: 'self',
          promotedStudentName: '',
        },
      ],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      status: BookingStatus.CONFIRMED,
    };

    mockBookingModel.findById
      .mockReturnValueOnce(mockFindByIdWith3Populates(bookingDoc))
      .mockReturnValueOnce(mockFindByIdWith3Populates(bookingDoc))
      .mockReturnValueOnce(mockFindByIdWith3Populates(bookingDoc))
      .mockReturnValueOnce(mockFindByIdWith3Populates(bookingDoc));

    const adminRes = await service.findOne(bookingId.toString(), 'admin');
    const coachRes = await service.findOne(bookingId.toString(), 'coach');
    const studentRes = await service.findOne(bookingId.toString(), 'student');
    const publicRes = await service.findOne(bookingId.toString(), 'public');

    expect(adminRes.withdrawalHistory).toHaveLength(1);
    expect(coachRes.withdrawalHistory).toHaveLength(1);
    expect(studentRes.withdrawalHistory).toBeUndefined();
    expect(publicRes.withdrawalHistory).toBeUndefined();
    expect(publicRes.students).toEqual([]);
    expect(publicRes.waitlist).toEqual([]);
    expect(publicRes.enrolledCount).toBe(1);
    expect(publicRes.waitlistCount).toBe(1);
  });

  it('deve enviar e-mail aos alunos inscritos quando a aula for cancelada', async () => {
    const existingDoc = {
      _id: bookingId,
      court: courtId,
      students: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INTERMEDIARIO,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      save: vi.fn().mockResolvedValue(undefined),
    };

    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(existingDoc),
      })
      .mockReturnValueOnce(mockFindByIdWith3Populates(existingDoc));
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockStudentModel.find.mockReturnValue({
      exec: vi.fn().mockResolvedValue([mockStudent]),
    });

    await service.cancelClass(bookingId.toString(), 'Chuva forte');

    expect(mockMailService.notifyClassCancelled).toHaveBeenCalledWith(
      expect.objectContaining({
        courtName: 'Quadra 1',
        reason: 'Chuva forte',
        students: [{ name: 'Lucas Andrade', email: 'lucas@email.com' }],
      }),
    );
  });

  it('deve enviar e-mail ao aluno quando seu nome for retirado da aula pelo admin', async () => {
    const existingDoc = {
      _id: bookingId,
      court: mockCourt,
      students: [studentId],
      waitlist: [],
      classLevel: ClassLevel.AVANCADO,
      date: '2026-12-05',
      startTime: '09:00',
      endTime: '10:00',
      status: BookingStatus.CONFIRMED,
    };

    mockBookingModel.findById
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(existingDoc),
        }),
      })
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({ ...existingDoc, students: [] }),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({ ...existingDoc, students: [] }),
      );
    mockBookingModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockStudentModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });

    await service.removeStudentFromBooking(
      bookingId.toString(),
      studentId.toString(),
    );

    expect(mockMailService.notifyStudentsRemoved).toHaveBeenCalledWith(
      expect.objectContaining({
        courtName: 'Quadra 1',
        students: [{ name: 'Lucas Andrade', email: 'lucas@email.com' }],
      }),
    );
  });

  it('deve permitir professor inserir aluno na aula e bloquear se já houver 16 alunos', async () => {
    const sixteenStudents = Array.from(
      { length: MAX_STUDENTS_PER_CLASS },
      () => new Types.ObjectId(),
    );

    mockBookingModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: bookingId,
        court: courtId,
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '09:00',
        status: BookingStatus.CONFIRMED,
        students: sixteenStudents,
        maxStudents: MAX_STUDENTS_PER_CLASS,
      }),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });

    await expect(
      service.addStudentToBooking(
        bookingId.toString(),
        studentId.toString(),
        'coach',
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
