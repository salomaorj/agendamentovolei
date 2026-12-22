import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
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
import { Student, StudentLevel } from '../students/schemas/student.schema.js';
import { MailService } from '../mail/mail.service.js';
import { WhatsAppService } from '../whatsapp/whatsapp.service.js';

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
    phone: '(21) 99999-1000',
    active: true,
  };

  const mockWaitlistFirst = {
    _id: waitlistFirstId,
    name: 'Camila Ferreira',
    email: 'camila@email.com',
    phone: '(21) 99999-2000',
    active: true,
  };

  const mockWaitlistSecond = {
    _id: waitlistSecondId,
    name: 'Rafael Mendes',
    email: 'rafael@email.com',
    phone: '(21) 99999-3000',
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
    updateMany: vi.fn(),
    insertMany: vi.fn(),
    deleteMany: vi.fn(),
  };

  const mockMailService = {
    notifyClassCancelled: vi.fn().mockResolvedValue(undefined),
    notifyStudentsRemoved: vi.fn().mockResolvedValue(undefined),
    notifyPromotedFromWaitlist: vi.fn().mockResolvedValue(undefined),
  };

  const mockWhatsAppService = {
    notifyPromotedFromWaitlist: vi.fn().mockResolvedValue(true),
    notifyCoachChanged: vi.fn().mockResolvedValue(true),
    notifyClassCancelled: vi.fn().mockResolvedValue(true),
    notifyEnrollmentChanged: vi.fn().mockResolvedValue(true),
    notifyCheckinOpened: vi.fn().mockResolvedValue(true),
  };

  const mockJwtService = {
    signAsync: vi.fn().mockResolvedValue('signed-quick-token'),
    verifyAsync: vi.fn(),
  };

  const mockConfigService = {
    get: vi.fn((key: string) =>
      key === 'APP_URL' ? 'https://escolinhabernard.com.br' : undefined,
    ),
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
    mockJwtService.signAsync.mockResolvedValue('signed-quick-token');
    mockConfigService.get.mockImplementation((key: string) =>
      key === 'APP_URL' ? 'https://escolinhabernard.com.br' : undefined,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(Court.name), useValue: mockCourtModel },
        { provide: getModelToken(Student.name), useValue: mockStudentModel },
        { provide: MailService, useValue: mockMailService },
        { provide: WhatsAppService, useValue: mockWhatsAppService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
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

  it('deve rejeitar horário final anterior/igual ao inicial ou duração menor que 15 minutos', async () => {
    mockCourtModel.findById.mockReturnValue({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '18:00',
        endTime: '18:00',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '18:00',
        endTime: '18:10',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create({
        courtId: courtId.toString(),
        date: '2026-12-05',
        startTime: '21:30',
        endTime: '22:30',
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
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ _id: bookingId, students: [studentId] }),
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
    expect(mockWhatsAppService.notifyPromotedFromWaitlist).toHaveBeenCalledWith(
      expect.objectContaining({
        courtName: 'Quadra 1',
        student: { name: 'Camila Ferreira', phone: '(21) 99999-2000' },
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

  it('deve criar aulas recorrentes nos dias da semana escolhidos até a data de término pulando conflitos', async () => {
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    // 2026-12-01 (Ter) até 2026-12-11 (Sex) com Ter(2), Qui(4), Sex(5) => 6 datas:
    // 12-01, 12-03, 12-04, 12-08, 12-10, 12-11. Simulamos 12-03 já ocupada.
    mockBookingModel.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([{ date: '2026-12-03' }]),
      }),
    });

    const firstId = new Types.ObjectId();
    mockBookingModel.insertMany.mockImplementationOnce(
      async (docs: Array<Record<string, unknown>>) =>
        docs.map((doc, idx) => ({
          ...doc,
          _id: idx === 0 ? firstId : new Types.ObjectId(),
        })),
    );

    mockBookingModel.findById.mockReturnValueOnce(
      mockFindByIdWith3Populates({
        toObject: () => ({
          _id: firstId,
          court: mockCourt,
          students: [],
          waitlist: [],
          withdrawalHistory: [],
          date: '2026-12-01',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: ClassLevel.INTERMEDIARIO,
          status: BookingStatus.CONFIRMED,
        }),
      }),
    );

    const result = (await service.create({
      courtId: courtId.toString(),
      date: '2026-12-01',
      startTime: '18:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      repeatDaysOfWeek: [2, 4, 5],
      repeatEndDate: '2026-12-11',
    })) as Record<string, unknown>;

    expect(mockBookingModel.insertMany).toHaveBeenCalledTimes(1);
    const insertedDocs = mockBookingModel.insertMany.mock.calls[0][0] as Array<{
      date: string;
      recurrenceGroupId: string;
      recurrenceEndDate: string;
    }>;
    expect(insertedDocs.map((d) => d.date)).toEqual([
      '2026-12-01',
      '2026-12-04',
      '2026-12-08',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(insertedDocs[0].recurrenceGroupId).toBeTruthy();
    expect(insertedDocs[0].recurrenceEndDate).toBe('2026-12-11');
    expect(result.createdCount).toBe(5);
    expect(result.skippedCount).toBe(1);
    expect(result.skippedDates).toEqual(['2026-12-03']);
  });

  it('deve consolidar histórico de aulas e frequência dos alunos que jogaram', async () => {
    const classDocs = [
      {
        toObject: () => ({
          _id: new Types.ObjectId(),
          court: mockCourt,
          date: '2026-12-01',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: ClassLevel.INICIANTE,
          status: BookingStatus.COMPLETED,
          students: [mockStudent, mockWaitlistFirst],
          waitlist: [],
          withdrawalHistory: [],
        }),
      },
      {
        toObject: () => ({
          _id: new Types.ObjectId(),
          court: mockCourt,
          date: '2026-11-28',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: ClassLevel.INICIANTE,
          status: BookingStatus.CONFIRMED,
          students: [mockStudent],
          waitlist: [],
          withdrawalHistory: [],
        }),
      },
      {
        toObject: () => ({
          _id: new Types.ObjectId(),
          court: mockCourt,
          date: '2026-11-26',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: ClassLevel.INICIANTE,
          status: BookingStatus.CANCELLED,
          cancellationReason: 'Chuva',
          students: [mockWaitlistSecond],
          waitlist: [],
          withdrawalHistory: [],
        }),
      },
    ];

    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          populate: vi.fn().mockReturnValue({
            sort: vi.fn().mockReturnValue({
              exec: vi.fn().mockResolvedValue(classDocs),
            }),
          }),
        }),
      }),
    });

    const history = await service.getClassHistory({});

    expect(history.summary.totalClasses).toBe(3);
    expect(history.summary.playedClassesCount).toBe(2);
    expect(history.summary.cancelledClassesCount).toBe(1);
    expect(history.summary.totalParticipations).toBe(3);
    expect(history.summary.uniqueStudentsCount).toBe(2);
    expect(history.studentAttendance[0]).toMatchObject({
      studentId: studentId.toString(),
      name: 'Lucas Andrade',
      classesCount: 2,
      lastClassDate: '2026-12-01',
    });
    expect(history.studentAttendance[1]).toMatchObject({
      studentId: waitlistFirstId.toString(),
      name: 'Camila Ferreira',
      classesCount: 1,
    });
  });

  it('deve bloquear check-in do aluno antes do horário programado na scheduler', async () => {
    const futureRelease = new Date(Date.now() + 2 * 60 * 60 * 1000);

    mockBookingModel.findById.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: bookingId,
          court: mockCourt,
          date: '2026-12-10',
          startTime: '18:00',
          endTime: '19:00',
          status: BookingStatus.CONFIRMED,
          students: [],
          maxStudents: MAX_STUDENTS_PER_CLASS,
          checkinOpenDaysBefore: 1,
          checkinOpenTime: '18:00',
          checkinOpensAt: futureRelease,
        }),
      }),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });

    await expect(
      service.checkIn(bookingId.toString(), studentId.toString()),
    ).rejects.toThrow(/Check-in ainda não liberado/);
  });

  it('deve salvar alunos pré-cadastrados e calcular checkinOpensAt por data em aulas recorrentes', async () => {
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockStudentModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([mockStudent]),
    });
    // Court conflicts & student conflicts
    mockBookingModel.find
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      })
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      });

    const firstId = new Types.ObjectId();
    mockBookingModel.insertMany.mockImplementationOnce(
      async (docs: Array<Record<string, unknown>>) =>
        docs.map((doc, idx) => ({
          ...doc,
          _id: idx === 0 ? firstId : new Types.ObjectId(),
        })),
    );
    mockBookingModel.findById.mockReturnValueOnce(
      mockFindByIdWith3Populates({
        toObject: () => ({
          _id: firstId,
          court: mockCourt,
          students: [mockStudent],
          preEnrolledStudents: [studentId],
          waitlist: [],
          withdrawalHistory: [],
          date: '2026-12-01',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: ClassLevel.INTERMEDIARIO,
          status: BookingStatus.CONFIRMED,
          checkinOpenDaysBefore: 1,
          checkinOpenTime: '18:00',
          checkinOpensAt: new Date('2026-11-30T18:00:00-03:00'),
        }),
      }),
    );

    await service.create({
      courtId: courtId.toString(),
      studentIds: [studentId.toString()],
      date: '2026-12-01',
      startTime: '18:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      repeatDaysOfWeek: [2, 4],
      repeatEndDate: '2026-12-04',
      checkinOpenDaysBefore: 1,
      checkinOpenTime: '18:00',
    });

    const insertedDocs = mockBookingModel.insertMany.mock.calls[0][0] as Array<{
      date: string;
      students: Types.ObjectId[];
      preEnrolledStudents: Types.ObjectId[];
      checkinOpensAt: Date;
    }>;

    expect(insertedDocs).toHaveLength(2);
    expect(insertedDocs[0].date).toBe('2026-12-01');
    expect(insertedDocs[0].preEnrolledStudents).toEqual([studentId]);
    expect(insertedDocs[0].students).toEqual([studentId]);
    expect(insertedDocs[0].checkinOpensAt.toISOString()).toBe(
      '2026-11-30T21:00:00.000Z',
    );
    expect(insertedDocs[1].date).toBe('2026-12-03');
    expect(insertedDocs[1].checkinOpensAt.toISOString()).toBe(
      '2026-12-02T21:00:00.000Z',
    );
  });

  it('deve apagar TODAS as aulas da série que ainda não aconteceram ao usar scope=future (independente da data clicada)', async () => {
    const groupId = 'series-group-abc';
    const clickedFutureId = new Types.ObjectId();
    const todayUpcomingId = new Types.ObjectId();
    const nextWeekId = new Types.ObjectId();

    mockBookingModel.findById.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: clickedFutureId,
            court: mockCourt,
            students: [],
            date: '2026-12-18',
            startTime: '18:00',
            endTime: '19:00',
            status: BookingStatus.CONFIRMED,
            recurrenceGroupId: groupId,
          }),
        }),
      }),
    });

    mockBookingModel.find.mockReturnValueOnce({
      sort: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          populate: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue([
              {
                _id: todayUpcomingId,
                court: mockCourt,
                students: [mockStudent],
                date: '2026-12-04',
                startTime: '20:00',
                endTime: '21:00',
                classLevel: ClassLevel.INTERMEDIARIO,
                status: BookingStatus.CONFIRMED,
              },
              {
                _id: nextWeekId,
                court: mockCourt,
                students: [mockStudent],
                date: '2026-12-11',
                startTime: '20:00',
                endTime: '21:00',
                classLevel: ClassLevel.INTERMEDIARIO,
                status: BookingStatus.CONFIRMED,
              },
              {
                _id: clickedFutureId,
                court: mockCourt,
                students: [mockStudent],
                date: '2026-12-18',
                startTime: '20:00',
                endTime: '21:00',
                classLevel: ClassLevel.INTERMEDIARIO,
                status: BookingStatus.CONFIRMED,
              },
            ]),
          }),
        }),
      }),
    });

    mockBookingModel.deleteMany.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ deletedCount: 3 }),
    });

    mockBookingModel.findOne.mockReturnValueOnce({
      sort: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({ date: '2026-12-02' }),
        }),
      }),
    });

    mockBookingModel.updateMany.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 2 }),
    });

    const res = await service.remove(clickedFutureId.toString(), 'future');

    // Query must filter by Brasília current date/time ($or) instead of existing.date
    const findQuery = mockBookingModel.find.mock.calls[0][0] as {
      recurrenceGroupId: string;
      status: { $ne: BookingStatus };
      $or: Array<Record<string, unknown>>;
    };
    expect(findQuery.recurrenceGroupId).toBe(groupId);
    expect(findQuery.status).toEqual({ $ne: BookingStatus.COMPLETED });
    expect(findQuery.$or).toHaveLength(2);
    expect(findQuery.$or[0]).toHaveProperty('date.$gt');
    expect(findQuery.$or[1]).toHaveProperty('startTime.$gt');

    expect(mockBookingModel.deleteMany).toHaveBeenCalledWith({
      _id: { $in: [todayUpcomingId, nextWeekId, clickedFutureId] },
    });
    expect(mockBookingModel.updateMany).toHaveBeenCalledWith(
      { recurrenceGroupId: groupId },
      { $set: { recurrenceEndDate: '2026-12-02' } },
    );
    // Consolidated email sent once for deduplicated student instead of 3 times
    expect(mockMailService.notifyClassCancelled).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      deleted: true,
      id: clickedFutureId.toString(),
      deletedCount: 3,
    });
  });

  it('deve replicar TODOS os campos editados (quadra, horários, nível, tipo, professor, status, alunos e check-in) para todas as aulas futuras da série', async () => {
    const groupId = 'series-edit-all';
    const court2Id = new Types.ObjectId();
    const mockCourt2 = {
      _id: court2Id,
      number: 2,
      name: 'Quadra 2',
      openTime: '06:00',
      closeTime: '22:00',
      status: CourtStatus.AVAILABLE,
    };

    const existingBooking = {
      _id: bookingId,
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      withdrawalHistory: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2026-12-06',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs antiga',
      recurrenceGroupId: groupId,
      checkinOpenDaysBefore: null,
      checkinOpenTime: '',
      checkinOpensAt: null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const futureOk = {
      _id: new Types.ObjectId(),
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2026-12-08',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs antiga',
      recurrenceGroupId: groupId,
      checkinOpenDaysBefore: null as number | null,
      checkinOpenTime: '',
      checkinOpensAt: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const futureConflict = {
      _id: new Types.ObjectId(),
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2026-12-10',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs antiga',
      recurrenceGroupId: groupId,
      checkinOpenDaysBefore: null as number | null,
      checkinOpenTime: '',
      checkinOpensAt: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    mockBookingModel.findById
      // 1. Load existing booking
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(existingBooking) })
      // 2. promoteFromWaitlist -> findById for existingBooking (empty waitlist)
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({ ...existingBooking, waitlist: [] }),
        }),
      })
      // 3. Final findOne serialization
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          toObject: () => ({
            ...existingBooking,
            court: mockCourt2,
            students: [mockWaitlistFirst],
          }),
        }),
      );

    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt2),
    });

    mockStudentModel.find
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue([mockWaitlistFirst]),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue([mockStudent]),
      });

    // ensureNoConflicts for existing: no court conflict, no student conflict
    mockBookingModel.findOne.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(null),
      }),
    });
    mockBookingModel.find
      // ensureNoStudentConflict
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          populate: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue([]),
          }),
        }),
      })
      // futureBookings query
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue([futureOk, futureConflict]),
      })
      // conflicts query for scheduleChanged -> 2026-12-10 conflicts on Quadra 2
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([{ date: '2026-12-10' }]),
        }),
      });

    mockBookingModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const result = (await service.update(bookingId.toString(), {
      courtId: court2Id.toString(),
      startTime: '19:00',
      endTime: '20:00',
      classLevel: ClassLevel.AVANCADO,
      coachName: 'Prof. Novo',
      notes: 'Obs nova',
      studentIds: [waitlistFirstId.toString()],
      checkinOpenDaysBefore: 1,
      checkinOpenTime: '09:00',
      applyToFutureSeries: true,
    })) as Record<string, unknown>;

    // Non-conflicting future date got ALL fields updated including court, time, removed old student, added new student
    expect(futureOk.court).toEqual(court2Id);
    expect(futureOk.startTime).toBe('19:00');
    expect(futureOk.endTime).toBe('20:00');
    expect(futureOk.classLevel).toBe(ClassLevel.AVANCADO);
    expect(futureOk.coachName).toBe('Prof. Novo');
    expect(futureOk.notes).toBe('Obs nova');
    expect(futureOk.students).toEqual([waitlistFirstId]);
    expect(futureOk.checkinOpenDaysBefore).toBe(1);
    expect(futureOk.checkinOpenTime).toBe('09:00');
    expect(futureOk.save).toHaveBeenCalledTimes(1);

    // Conflicting future date kept its old court/time to avoid double-booking, while still receiving other updates
    expect(futureConflict.court).toEqual(courtId);
    expect(futureConflict.startTime).toBe('18:00');
    expect(futureConflict.classLevel).toBe(ClassLevel.AVANCADO);
    expect(futureConflict.coachName).toBe('Prof. Novo');
    expect(futureConflict.students).toEqual([waitlistFirstId]);
    expect(futureConflict.save).toHaveBeenCalledTimes(1);

    expect(result.updatedFutureCount).toBe(2);
    expect(result.skippedFutureCount).toBe(1);
  });

  it('deve atualizar os dias da semana da recorrência (removendo dias desmarcados, mantendo dias preservados e criando novos dias)', async () => {
    const groupId = new Types.ObjectId().toString();
    const bookingId = new Types.ObjectId();
    const futureWedId = new Types.ObjectId();
    const futureMon2Id = new Types.ObjectId();
    const insertedFriId = new Types.ObjectId();

    // 2030-06-03 = Mon(1), 2030-06-05 = Wed(3), 2030-06-07 = Fri(5), 2030-06-10 = Mon(1), 2030-06-12 = Wed(3)
    const existingMon = {
      _id: bookingId,
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2030-06-03',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs',
      recurrenceGroupId: groupId,
      recurrenceDaysOfWeek: [1, 3],
      recurrenceEndDate: '2030-06-12',
      checkinOpenDaysBefore: null as number | null,
      checkinOpenTime: '',
      checkinOpensAt: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const futureWed = {
      _id: futureWedId,
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2030-06-05',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs',
      recurrenceGroupId: groupId,
      recurrenceDaysOfWeek: [1, 3],
      recurrenceEndDate: '2030-06-12',
      checkinOpenDaysBefore: null as number | null,
      checkinOpenTime: '',
      checkinOpensAt: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const futureMon2 = {
      _id: futureMon2Id,
      court: courtId,
      students: [studentId],
      preEnrolledStudents: [studentId],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      classType: 'Aula',
      date: '2030-06-10',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: 'Obs',
      recurrenceGroupId: groupId,
      recurrenceDaysOfWeek: [1, 3],
      recurrenceEndDate: '2030-06-12',
      checkinOpenDaysBefore: null as number | null,
      checkinOpenTime: '',
      checkinOpensAt: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    // First verify empty repeatDaysOfWeek is rejected
    mockBookingModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(existingMon),
    });
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await expect(
      service.update(bookingId.toString(), {
        applyToFutureSeries: true,
        repeatDaysOfWeek: [],
      }),
    ).rejects.toThrow(BadRequestException);

    // Now test changing [1, 3] (Mon, Wed) -> [3, 5] (Wed, Fri) + new time & coach
    mockBookingModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(existingMon) })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          toObject: () => ({
            ...existingMon,
            _id: insertedFriId,
            date: '2030-06-07',
            startTime: '19:00',
            endTime: '20:00',
            coachName: 'Prof. Recorrência',
            recurrenceDaysOfWeek: [3, 5],
            court: mockCourt,
            students: [mockStudent],
          }),
        }),
      );

    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    // firstInSeries query -> earliest date in series is 2030-06-03
    mockBookingModel.findOne.mockReturnValueOnce({
      sort: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({ date: '2030-06-03' }),
        }),
      }),
    });

    mockBookingModel.find
      // 1. futureBookings query
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue([futureWed, futureMon2]),
      })
      // 2. conflicts query for scheduleChanged on keptFutureBookings (2030-06-05 -> no conflict)
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      })
      // 3. conflicts query for newly generated dates (2030-06-07 free, 2030-06-12 conflicts)
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([{ date: '2030-06-12' }]),
        }),
      });

    mockBookingModel.deleteMany.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ deletedCount: 2 }),
    });
    mockBookingModel.insertMany.mockResolvedValueOnce([{ _id: insertedFriId }]);
    mockBookingModel.updateMany.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 2 }),
    });

    const result = (await service.update(bookingId.toString(), {
      startTime: '19:00',
      endTime: '20:00',
      coachName: 'Prof. Recorrência',
      repeatDaysOfWeek: [3, 5],
      applyToFutureSeries: true,
    })) as Record<string, unknown>;

    // Existing Mon (2030-06-03) and futureMon2 (2030-06-10) were deleted without saving existingMon
    expect(existingMon.save).not.toHaveBeenCalled();
    expect(mockBookingModel.deleteMany).toHaveBeenCalledWith({
      _id: { $in: [futureMon2Id, bookingId] },
    });

    // Kept Wed (2030-06-05) was updated with new time, coach, and recurrenceDaysOfWeek
    expect(futureWed.startTime).toBe('19:00');
    expect(futureWed.endTime).toBe('20:00');
    expect(futureWed.coachName).toBe('Prof. Recorrência');
    expect(futureWed.recurrenceDaysOfWeek).toEqual([3, 5]);
    expect(futureWed.save).toHaveBeenCalledTimes(1);

    // New Fri (2030-06-07) was created, while conflicting Wed (2030-06-12) was skipped
    expect(mockBookingModel.insertMany).toHaveBeenCalledTimes(1);
    const insertedPayload = mockBookingModel.insertMany.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(insertedPayload).toHaveLength(1);
    expect(insertedPayload[0].date).toBe('2030-06-07');
    expect(insertedPayload[0].startTime).toBe('19:00');
    expect(insertedPayload[0].endTime).toBe('20:00');
    expect(insertedPayload[0].coachName).toBe('Prof. Recorrência');
    expect(insertedPayload[0].recurrenceDaysOfWeek).toEqual([3, 5]);

    expect(mockBookingModel.updateMany).toHaveBeenCalledWith(
      { recurrenceGroupId: groupId },
      { $set: { recurrenceDaysOfWeek: [3, 5] } },
    );

    expect(result.updatedFutureCount).toBe(1);
    expect(result.addedFutureCount).toBe(1);
    expect(result.removedFutureCount).toBe(2);
    expect(result.skippedFutureCount).toBe(1);
  });

  it('deve notificar por WhatsApp a troca de professor apenas para alunos inscritos que habilitaram essa preferência', async () => {
    const optedInStudent = {
      ...mockStudent,
      whatsappNotifications: { coachChanged: true },
    };
    const optedOutStudent = {
      ...mockWaitlistFirst,
      whatsappNotifications: { coachChanged: false },
    };

    const existingBooking = {
      _id: bookingId,
      court: courtId,
      students: [optedInStudent._id, optedOutStudent._id],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INTERMEDIARIO,
      date: '2030-06-15',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Antigo',
      status: BookingStatus.CONFIRMED,
      cancellationReason: '',
      notes: '',
      save: vi.fn().mockResolvedValue(undefined),
    };

    mockBookingModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(existingBooking) })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...existingBooking,
          coachName: 'Prof. Novo',
          court: mockCourt,
          toObject() {
            return this;
          },
        }),
      );
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });
    mockBookingModel.findOne.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(null),
      }),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockStudentModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([optedInStudent, optedOutStudent]),
    });

    await service.update(bookingId.toString(), { coachName: 'Prof. Novo' });

    expect(mockWhatsAppService.notifyCoachChanged).toHaveBeenCalledTimes(1);
    expect(mockWhatsAppService.notifyCoachChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        student: { name: optedInStudent.name, phone: optedInStudent.phone },
        previousCoachName: 'Prof. Antigo',
        newCoachName: 'Prof. Novo',
      }),
    );
  });

  it('deve notificar por WhatsApp quando a equipe insere ou remove aluno, mas NÃO quando o próprio aluno faz check-in/check-out', async () => {
    const enrolledBooking = {
      _id: bookingId,
      court: courtId,
      students: [],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INICIANTE,
      date: '2030-06-15',
      startTime: '18:00',
      endTime: '19:00',
      coachName: 'Prof. Carla',
      status: BookingStatus.CONFIRMED,
    };

    // 1) Staff adds student -> MUST notify enrollmentChanged ('added')
    mockBookingModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(enrolledBooking) })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...enrolledBooking,
          students: [mockStudent],
          court: mockCourt,
          toObject() {
            return this;
          },
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...enrolledBooking,
        students: [mockStudent._id],
      }),
    });
    mockCourtModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockCourt),
    });

    await service.addStudentToBooking(
      bookingId.toString(),
      studentId.toString(),
      'coach',
    );

    expect(mockWhatsAppService.notifyEnrollmentChanged).toHaveBeenCalledTimes(1);
    expect(mockWhatsAppService.notifyEnrollmentChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        student: { name: mockStudent.name, phone: mockStudent.phone },
        action: 'added',
        coachName: 'Prof. Carla',
      }),
    );

    vi.clearAllMocks();

    // 2) Student self check-in -> MUST NOT notify enrollmentChanged
    mockBookingModel.findById
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            ...enrolledBooking,
            court: mockCourt,
          }),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...enrolledBooking,
          students: [mockStudent],
          court: mockCourt,
          toObject() {
            return this;
          },
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...enrolledBooking,
        students: [mockStudent._id],
      }),
    });

    await service.checkIn(bookingId.toString(), studentId.toString());

    expect(mockWhatsAppService.notifyEnrollmentChanged).not.toHaveBeenCalled();

    // 3) Student self check-out -> MUST NOT notify enrollmentChanged
    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          ...enrolledBooking,
          students: [mockStudent._id],
        }),
      })
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            ...enrolledBooking,
            court: mockCourt,
            students: [],
            waitlist: [],
          }),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...enrolledBooking,
          students: [],
          court: mockCourt,
          toObject() {
            return this;
          },
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ _id: bookingId, students: [studentId] }),
    });
    mockBookingModel.updateOne
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }) });

    await service.checkOut(bookingId.toString(), studentId.toString());

    expect(mockWhatsAppService.notifyEnrollmentChanged).not.toHaveBeenCalled();
  });

  it('deve notificar liberação de check-in para elegíveis e também para pré-cadastrados com aviso e link direto', async () => {
    const referenceDate = new Date('2030-06-14T11:02:00Z'); // 08:02 Brasília
    const openedBooking = {
      _id: bookingId,
      court: mockCourt,
      students: [studentId], // Lucas is pre-enrolled -> receives alreadyEnrolled: true notice
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INTERMEDIARIO,
      date: '2030-06-15',
      startTime: '19:00',
      endTime: '20:00',
      coachName: 'Prof. Bernard',
      status: BookingStatus.CONFIRMED,
      checkinOpensAt: new Date('2030-06-14T11:00:00Z'),
      checkinNotificationSentAt: null,
    };

    const eligibleStudent = {
      ...mockWaitlistFirst,
      level: ClassLevel.INTERMEDIARIO,
      whatsappNotifications: { checkinOpened: true },
    };
    const optedOutStudent = {
      ...mockWaitlistSecond,
      level: ClassLevel.INTERMEDIARIO,
      whatsappNotifications: { checkinOpened: false },
    };
    const alreadyEnrolledStudent = {
      ...mockStudent,
      level: ClassLevel.INTERMEDIARIO,
      whatsappNotifications: { checkinOpened: true },
    };

    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([openedBooking]),
        }),
      }),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...openedBooking,
        checkinNotificationSentAt: referenceDate,
      }),
    });
    mockStudentModel.find.mockReturnValueOnce({
      exec: vi
        .fn()
        .mockResolvedValue([
          eligibleStudent,
          optedOutStudent,
          alreadyEnrolledStudent,
        ]),
    });

    const processedCount =
      await service.processRecentlyOpenedCheckins(referenceDate);

    expect(processedCount).toBe(1);
    expect(mockWhatsAppService.notifyCheckinOpened).toHaveBeenCalledTimes(2);
    expect(mockWhatsAppService.notifyCheckinOpened).toHaveBeenCalledWith({
      student: { name: eligibleStudent.name, phone: eligibleStudent.phone },
      classes: [
        {
          courtName: 'Quadra 1',
          date: '2030-06-15',
          startTime: '19:00',
          endTime: '20:00',
          classLevel: ClassLevel.INTERMEDIARIO,
          coachName: 'Prof. Bernard',
          actionUrl:
            'https://escolinhabernard.com.br/aula-rapida?t=signed-quick-token',
        },
      ],
    });
    expect(mockWhatsAppService.notifyCheckinOpened).toHaveBeenCalledWith({
      student: {
        name: alreadyEnrolledStudent.name,
        phone: alreadyEnrolledStudent.phone,
      },
      classes: [
        {
          courtName: 'Quadra 1',
          date: '2030-06-15',
          startTime: '19:00',
          endTime: '20:00',
          classLevel: ClassLevel.INTERMEDIARIO,
          coachName: 'Prof. Bernard',
          alreadyEnrolled: true,
          actionUrl:
            'https://escolinhabernard.com.br/aula-rapida?t=signed-quick-token',
        },
      ],
    });
  });

  it('deve rejeitar token inválido ou com purpose incorreto nos endpoints de link rápido do WhatsApp', async () => {
    mockJwtService.verifyAsync.mockResolvedValueOnce({
      purpose: 'wrong-purpose',
      sub: studentId.toString(),
      bookingId: bookingId.toString(),
    });

    await expect(service.getQuickActionState('bad-token')).rejects.toThrow(
      UnauthorizedException,
    );

    mockJwtService.verifyAsync.mockRejectedValueOnce(new Error('expired'));
    await expect(service.quickActionCheckIn('expired-token')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('não deve duplicar histórico nem promover novamente quando checkOut concorrente já removeu o aluno', async () => {
    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          _id: bookingId,
          status: BookingStatus.CONFIRMED,
          students: [studentId],
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          _id: bookingId,
          court: mockCourt,
          students: [],
          waitlist: [],
          status: BookingStatus.CONFIRMED,
          toObject() {
            return this;
          },
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockStudent),
    });
    // Simula que outra requisição paralela já retirou o aluno da lista
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });

    await service.checkOut(bookingId.toString(), studentId.toString());

    expect(mockBookingModel.updateOne).not.toHaveBeenCalled();
    expect(mockWhatsAppService.notifyPromotedFromWaitlist).not.toHaveBeenCalled();
  });

  it('deve permitir admin/professor/coordenador inserir aluno na fila de espera quando a aula estiver lotada (16/16) e bloquear se ainda houver vagas', async () => {
    const fullStudentIds = Array.from(
      { length: MAX_STUDENTS_PER_CLASS },
      () => new Types.ObjectId(),
    );
    const fullBooking = {
      _id: bookingId,
      court: courtId,
      students: fullStudentIds,
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: ClassLevel.INTERMEDIARIO,
      date: '2030-06-15',
      startTime: '19:00',
      endTime: '20:00',
      status: BookingStatus.CONFIRMED,
    };

    mockBookingModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(fullBooking) })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...fullBooking,
          court: mockCourt,
          waitlist: [
            { student: mockWaitlistFirst, joinedAt: new Date().toISOString() },
          ],
          toObject() {
            return this;
          },
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockWaitlistFirst),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.updateOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const updated = (await service.addStudentToWaitlistByStaff(
      bookingId.toString(),
      waitlistFirstId.toString(),
      'coach',
    )) as { waitlistCount?: number };

    expect(mockBookingModel.updateOne).toHaveBeenCalledWith(
      {
        _id: bookingId,
        'waitlist.student': { $ne: waitlistFirstId },
      },
      expect.objectContaining({
        $push: {
          waitlist: expect.objectContaining({ student: waitlistFirstId }),
        },
      }),
    );
    expect(updated.waitlistCount).toBe(1);

    // Reject if class still has available spots
    mockBookingModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...fullBooking,
        students: fullStudentIds.slice(0, 10),
      }),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(mockWaitlistSecond),
    });

    await expect(
      service.addStudentToWaitlistByStaff(
        bookingId.toString(),
        waitlistSecondId.toString(),
        'admin',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve promover o 1º da fila e notificar por WhatsApp quando professor/coordenador remove um aluno de uma aula lotada', async () => {
    const otherFifteen = Array.from({ length: 15 }, () => new Types.ObjectId());
    const fullWithWaitlist = {
      _id: bookingId,
      court: mockCourt,
      date: '2030-06-15',
      startTime: '19:00',
      endTime: '20:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      status: BookingStatus.CONFIRMED,
      students: [studentId, ...otherFifteen],
      waitlist: [
        { student: waitlistFirstId, joinedAt: new Date('2030-06-10T10:00:00Z') },
      ],
      maxStudents: MAX_STUDENTS_PER_CLASS,
    };

    const afterPull = {
      ...fullWithWaitlist,
      students: [...otherFifteen],
      waitlist: [
        { student: waitlistFirstId, joinedAt: new Date('2030-06-10T10:00:00Z') },
      ],
      save: vi.fn().mockResolvedValue(undefined),
    };

    mockBookingModel.findById
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(fullWithWaitlist),
        }),
      })
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(afterPull),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...afterPull,
          students: [...otherFifteen, mockWaitlistFirst],
          waitlist: [],
          withdrawalHistory: [
            {
              student: studentId,
              studentName: mockStudent.name,
              removedAt: new Date(),
              removedBy: 'admin',
              promotedStudentName: mockWaitlistFirst.name,
            },
          ],
          toObject() {
            return this;
          },
        }),
      );

    mockBookingModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockBookingModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockStudentModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(mockStudent) })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(mockWaitlistFirst),
      });

    const result = await service.removeStudentFromBooking(
      bookingId.toString(),
      studentId.toString(),
      'coach',
    );

    expect(afterPull.students).toContain(waitlistFirstId);
    expect(afterPull.waitlist).toHaveLength(0);
    expect(mockWhatsAppService.notifyPromotedFromWaitlist).toHaveBeenCalledWith(
      expect.objectContaining({
        student: {
          name: mockWaitlistFirst.name,
          phone: mockWaitlistFirst.phone,
        },
      }),
    );
    expect(mockWhatsAppService.notifyEnrollmentChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        student: { name: mockStudent.name, phone: mockStudent.phone },
        action: 'removed',
      }),
    );
    expect(result.withdrawalHistory).toHaveLength(1);
  });

  it('deve marcar e desmarcar check-in externo para aluno inscrito e expor apenas para staff', async () => {
    const enrolledBooking = {
      _id: bookingId,
      court: mockCourt,
      date: '2030-06-15',
      startTime: '19:00',
      endTime: '20:00',
      classLevel: ClassLevel.INTERMEDIARIO,
      status: BookingStatus.CONFIRMED,
      students: [studentId],
      externalCheckinStudents: [],
      waitlist: [],
      withdrawalHistory: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      toObject() {
        return this;
      },
    };

    mockBookingModel.updateOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(enrolledBooking),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...enrolledBooking,
          externalCheckinStudents: [studentId],
          toObject() {
            return this;
          },
        }),
      );

    const checked = await service.setStudentExternalCheckin(
      bookingId.toString(),
      studentId.toString(),
      true,
      'coach',
    );

    expect(mockBookingModel.updateOne).toHaveBeenCalledWith(
      { _id: bookingId },
      { $addToSet: { externalCheckinStudents: studentId } },
    );
    expect(checked.externalCheckinStudents).toEqual([studentId.toString()]);

    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          ...enrolledBooking,
          externalCheckinStudents: [studentId],
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...enrolledBooking,
          externalCheckinStudents: [],
          toObject() {
            return this;
          },
        }),
      );

    const unchecked = await service.setStudentExternalCheckin(
      bookingId.toString(),
      studentId.toString(),
      false,
      'admin',
    );

    expect(mockBookingModel.updateOne).toHaveBeenLastCalledWith(
      { _id: bookingId },
      { $pull: { externalCheckinStudents: studentId } },
    );
    expect(unchecked.externalCheckinStudents).toEqual([]);

    mockBookingModel.findById.mockReturnValueOnce(
      mockFindByIdWith3Populates({
        ...enrolledBooking,
        externalCheckinStudents: [studentId],
        toObject() {
          return this;
        },
      }),
    );

    const studentView = await service.findOne(bookingId.toString(), 'student');
    expect(studentView.externalCheckinStudents).toBeUndefined();
  });

  it('deve rejeitar check-in externo quando aula estiver cancelada ou aluno não inscrito', async () => {
    const otherStudentId = new Types.ObjectId();

    mockBookingModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: bookingId,
        status: BookingStatus.CANCELLED,
        students: [studentId],
      }),
    });

    await expect(
      service.setStudentExternalCheckin(
        bookingId.toString(),
        studentId.toString(),
        true,
        'coach',
      ),
    ).rejects.toThrow(BadRequestException);

    mockBookingModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: bookingId,
        status: BookingStatus.CONFIRMED,
        students: [studentId],
      }),
    });

    await expect(
      service.setStudentExternalCheckin(
        bookingId.toString(),
        otherStudentId.toString(),
        true,
        'coach',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve bloquear auto-inscrição (checkIn, joinWaitlist e link rápido) de Iniciante/Iniciante Plus em aulas Intermediário, Intermediário Plus e Avançado', async () => {
    const beginnerLevels = [
      StudentLevel.INICIANTE,
      StudentLevel.INICIANTE_PLUS,
    ];
    const restrictedLevels = [
      ClassLevel.INTERMEDIARIO,
      ClassLevel.INTERMEDIARIO_PLUS,
      ClassLevel.AVANCADO,
    ];

    for (const studentLevel of beginnerLevels) {
      for (const classLevel of restrictedLevels) {
        const beginnerStudent = {
          ...mockStudent,
          _id: studentId,
          level: studentLevel,
          active: true,
        };
        const targetBooking = {
          _id: bookingId,
          court: mockCourt,
          date: '2026-12-05',
          startTime: '08:00',
          endTime: '09:00',
          classLevel,
          status: BookingStatus.CONFIRMED,
          students: [],
          waitlist: [],
          maxStudents: MAX_STUDENTS_PER_CLASS,
        };

        mockBookingModel.findById.mockReturnValueOnce({
          populate: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue(targetBooking),
          }),
        });
        mockStudentModel.findById.mockReturnValueOnce({
          exec: vi.fn().mockResolvedValue(beginnerStudent),
        });
        await expect(
          service.checkIn(bookingId.toString(), studentId.toString()),
        ).rejects.toThrow(ForbiddenException);

        mockBookingModel.findById.mockReturnValueOnce({
          exec: vi.fn().mockResolvedValue({
            ...targetBooking,
            students: Array.from(
              { length: MAX_STUDENTS_PER_CLASS },
              () => new Types.ObjectId(),
            ),
          }),
        });
        mockStudentModel.findById.mockReturnValueOnce({
          exec: vi.fn().mockResolvedValue(beginnerStudent),
        });
        await expect(
          service.joinWaitlist(bookingId.toString(), studentId.toString()),
        ).rejects.toThrow(ForbiddenException);
      }
    }

    // Quick action state should flag levelRestricted: true and quickActionCheckIn should reject
    const jwtService = (
      service as unknown as {
        jwtService: { verifyAsync: ReturnType<typeof vi.fn> };
      }
    ).jwtService;
    jwtService.verifyAsync = vi.fn().mockResolvedValue({
      purpose: 'whatsapp-class-action',
      bookingId: bookingId.toString(),
      sub: studentId.toString(),
    });
    const beginnerStudent = {
      ...mockStudent,
      _id: studentId,
      level: StudentLevel.INICIANTE,
      active: true,
    };
    const advancedBooking = {
      _id: bookingId,
      court: mockCourt,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      classLevel: ClassLevel.AVANCADO,
      classType: 'Aula',
      status: BookingStatus.CONFIRMED,
      students: [],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
    };
    mockBookingModel.findById.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(advancedBooking),
      }),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(beginnerStudent),
    });
    const state = await service.getQuickActionState('valid-token');
    expect(state.studentLevel).toBe(StudentLevel.INICIANTE);
    expect(state.levelRestricted).toBe(true);

    mockBookingModel.findById.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(advancedBooking),
      }),
    });
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(beginnerStudent),
    });
    await expect(service.quickActionCheckIn('valid-token')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('deve permitir checkIn compatível com nível e permitir equipe inserir Iniciante em aula Intermediário/Avançado', async () => {
    const beginnerStudent = {
      ...mockStudent,
      _id: studentId,
      level: StudentLevel.INICIANTE,
      active: true,
    };
    const beginnerBooking = {
      _id: bookingId,
      court: mockCourt,
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '09:00',
      classLevel: ClassLevel.INICIANTE_PLUS,
      status: BookingStatus.CONFIRMED,
      students: [],
      waitlist: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      toObject() {
        return this;
      },
    };
    const advancedBooking = {
      ...beginnerBooking,
      classLevel: ClassLevel.AVANCADO,
    };

    // Iniciante -> Iniciante Plus allowed
    mockBookingModel.findById
      .mockReturnValueOnce({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(beginnerBooking),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...beginnerBooking,
          students: [beginnerStudent],
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(beginnerStudent),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...beginnerBooking,
        students: [studentId],
      }),
    });

    await expect(
      service.checkIn(bookingId.toString(), studentId.toString()),
    ).resolves.toBeDefined();

    // Staff can add Iniciante to Avançado class
    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(advancedBooking),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...advancedBooking,
          students: [beginnerStudent],
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(beginnerStudent),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.findOneAndUpdate.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        ...advancedBooking,
        students: [studentId],
      }),
    });

    await expect(
      service.addStudentToBooking(
        bookingId.toString(),
        studentId.toString(),
        'coach',
      ),
    ).resolves.toBeDefined();

    // Staff can also add Iniciante to waitlist of full Avançado class
    mockBookingModel.findById
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          ...advancedBooking,
          students: Array.from(
            { length: MAX_STUDENTS_PER_CLASS },
            () => new Types.ObjectId(),
          ),
        }),
      })
      .mockReturnValueOnce(
        mockFindByIdWith3Populates({
          ...advancedBooking,
          students: [],
          waitlist: [{ student: beginnerStudent, joinedAt: new Date() }],
        }),
      );
    mockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(beginnerStudent),
    });
    mockBookingModel.find.mockReturnValueOnce({
      populate: vi.fn().mockReturnValue({
        populate: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    mockBookingModel.updateOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
    });

    await expect(
      service.addStudentToWaitlistByStaff(
        bookingId.toString(),
        studentId.toString(),
        'coach',
      ),
    ).resolves.toBeDefined();
  });
});
