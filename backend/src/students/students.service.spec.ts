import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import mongoose, { Types } from 'mongoose';
import { vi } from 'vitest';
import { StudentsService } from './students.service.js';
import {
  Student,
  StudentGender,
  StudentLevel,
  StudentSchema,
} from './schemas/student.schema.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { SubmitParqDto } from './dto/submit-parq.dto.js';
import type { StudentParq } from './schemas/student-parq.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationSource,
} from './schemas/student-registration-log.schema.js';
import { Booking } from '../bookings/schemas/booking.schema.js';
import { User, UserRole } from '../auth/schemas/user.schema.js';
import { CourtRental, RentalStatus } from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentPlayerSource,
} from '../tournaments/schemas/tournament-category.schema.js';

describe('StudentsService', () => {
  let service: StudentsService;

  const studentId = new Types.ObjectId();
  const savedStudentDocs: Array<Record<string, unknown>> = [];

  class MockStudentModel {
    static find = vi.fn();
    static findOne = vi.fn();
    static findById = vi.fn();
    static deleteOne = vi.fn();

    _id = studentId;
    name: string;
    phone: string;
    email: string;
    level: StudentLevel;
    gender: StudentGender | null;
    notes: string;
    active: boolean;

    constructor(data: Record<string, unknown>) {
      this.name = typeof data.name === 'string' ? data.name : '';
      this.phone = typeof data.phone === 'string' ? data.phone : '';
      this.email = typeof data.email === 'string' ? data.email : '';
      this.level = (data.level as StudentLevel) ?? StudentLevel.INICIANTE;
      this.gender = (data.gender as StudentGender | null) ?? null;
      this.notes = typeof data.notes === 'string' ? data.notes : '';
      this.active = data.active !== false;
    }

    save = vi.fn().mockImplementation(async () => {
      savedStudentDocs.push({
        _id: this._id,
        name: this.name,
        phone: this.phone,
        email: this.email,
        level: this.level,
        gender: this.gender,
        notes: this.notes,
        active: this.active,
      });
      return this;
    });
  }

  const mockRegistrationLogModel = {
    create: vi.fn(),
    find: vi.fn(),
  };
  const mockBookingModel = {
    updateMany: vi.fn(),
  };
  const mockUserModel = {
    find: vi.fn(),
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
  };
  const mockRentalModel = {
    updateMany: vi.fn(),
  };
  const mockTournamentCategoryModel = {
    updateMany: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    savedStudentDocs.length = 0;

    MockStudentModel.find.mockReturnValue({
      lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
    });
    MockStudentModel.deleteOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    mockRegistrationLogModel.create.mockResolvedValue({});
    mockRegistrationLogModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
      }),
    });
    mockBookingModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockUserModel.find.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
      }),
    });
    mockUserModel.deleteMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    mockUserModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
    });
    mockRentalModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockTournamentCategoryModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsService,
        { provide: getModelToken(Student.name), useValue: MockStudentModel },
        {
          provide: getModelToken(StudentRegistrationLog.name),
          useValue: mockRegistrationLogModel,
        },
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(User.name), useValue: mockUserModel },
        { provide: getModelToken(CourtRental.name), useValue: mockRentalModel },
        {
          provide: getModelToken(TournamentCategory.name),
          useValue: mockTournamentCategoryModel,
        },
      ],
    }).compile();

    service = module.get<StudentsService>(StudentsService);
  });

  it('deve criar aluno salvando o gender obrigatório informado', async () => {
    MockStudentModel.findOne
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(null) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(null) });

    await service.create({
      name: 'Camila Ferreira',
      phone: '(21) 98456-7890',
      level: StudentLevel.INTERMEDIARIO,
      gender: StudentGender.FEMININO,
    });

    await service.create({
      name: 'Lucas Andrade',
      phone: '(21) 99123-4567',
      level: StudentLevel.INICIANTE,
      gender: StudentGender.MASCULINO,
    });

    expect(savedStudentDocs).toHaveLength(2);
    expect(savedStudentDocs[0]).toMatchObject({
      name: 'Camila Ferreira',
      gender: StudentGender.FEMININO,
    });
    expect(savedStudentDocs[1]).toMatchObject({
      name: 'Lucas Andrade',
      gender: StudentGender.MASCULINO,
    });
  });

  it('deve atualizar, limpar com null e preservar gender quando omitido no update', async () => {
    const studentDoc = {
      _id: studentId,
      name: 'Pedro Henrique',
      phone: '(21) 97654-3210',
      email: 'pedro@volei.com',
      level: StudentLevel.INTERMEDIARIO,
      gender: null as StudentGender | null,
      notes: '',
      active: true,
      save: vi.fn().mockImplementation(async function (this: unknown) {
        return this;
      }),
    };

    MockStudentModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) });

    await service.update(studentId.toString(), {
      gender: StudentGender.MASCULINO,
    });
    expect(studentDoc.gender).toBe(StudentGender.MASCULINO);

    await service.update(studentId.toString(), { notes: 'Treina à noite' });
    expect(studentDoc.gender).toBe(StudentGender.MASCULINO);

    await service.update(studentId.toString(), { gender: null });
    expect(studentDoc.gender).toBeNull();
  });

  it('deve exigir gender válido no CreateStudentDto e permitir omissão no UpdateStudentDto', async () => {
    const base = {
      name: 'Ana Clara',
      phone: '(21) 99999-9999',
    };

    const validMale = plainToInstance(CreateStudentDto, {
      ...base,
      gender: StudentGender.MASCULINO,
    });
    const validFemale = plainToInstance(CreateStudentDto, {
      ...base,
      gender: StudentGender.FEMININO,
    });

    expect(await validate(validMale)).toHaveLength(0);
    expect(await validate(validFemale)).toHaveLength(0);

    for (const invalidGender of [undefined, null, '', 'Outro']) {
      const invalidDto = plainToInstance(CreateStudentDto, {
        ...base,
        ...(invalidGender !== undefined ? { gender: invalidGender } : {}),
      });
      expect((await validate(invalidDto)).length).toBeGreaterThan(0);
    }

    expect(
      await validate(plainToInstance(UpdateStudentDto, { notes: 'Atualizado' })),
    ).toHaveLength(0);
    expect(
      await validate(
        plainToInstance(UpdateStudentDto, { gender: StudentGender.MASCULINO }),
      ),
    ).toHaveLength(0);
    expect(
      await validate(
        plainToInstance(UpdateStudentDto, { gender: StudentGender.FEMININO }),
      ),
    ).toHaveLength(0);
    expect(
      (
        await validate(plainToInstance(UpdateStudentDto, { gender: '' }))
      ).length,
    ).toBeGreaterThan(0);
    expect(
      (
        await validate(plainToInstance(UpdateStudentDto, { gender: 'Outro' }))
      ).length,
    ).toBeGreaterThan(0);
  });

  it('deve validar gender no StudentSchema do Mongoose para null, Masculino e Feminino e rejeitar valores inválidos', async () => {
    const TestStudentModel =
      mongoose.models.StudentSchemaGenderTest ||
      mongoose.model('StudentSchemaGenderTest', StudentSchema);

    const docNull = new TestStudentModel({
      name: 'Sem Sexo',
      phone: '(21) 99999-0000',
    });
    expect(docNull.gender).toBeNull();
    await expect(docNull.validate()).resolves.toBeUndefined();

    const docMale = new TestStudentModel({
      name: 'Lucas',
      phone: '(21) 99999-0001',
      gender: StudentGender.MASCULINO,
    });
    await expect(docMale.validate()).resolves.toBeUndefined();

    const docFemale = new TestStudentModel({
      name: 'Camila',
      phone: '(21) 99999-0002',
      gender: StudentGender.FEMININO,
    });
    await expect(docFemale.validate()).resolves.toBeUndefined();

    const docInvalid = new TestStudentModel({
      name: 'Invalido',
      phone: '(21) 99999-0003',
      gender: 'Outro',
    });
    await expect(docInvalid.validate()).rejects.toThrow();
  });

  it('deve remover o usuário vinculado e limpar referências em aulas, aluguéis e torneios ao excluir aluno', async () => {
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: studentId,
        name: 'Gabriel Araújo',
        email: 'GabrielAraujoC96@gmail.com',
      }),
    });

    const result = await service.remove(studentId.toString());

    expect(result).toEqual({ deleted: true, id: studentId.toString() });
    expect(mockUserModel.deleteMany).toHaveBeenCalledWith({
      role: UserRole.STUDENT,
      $or: [{ student: studentId }, { email: 'gabrielaraujoc96@gmail.com' }],
    });
    expect(mockUserModel.updateMany).toHaveBeenCalledWith(
      { student: studentId, role: { $ne: UserRole.STUDENT } },
      { $set: { student: null } },
    );
    expect(mockBookingModel.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        $or: expect.arrayContaining([{ preEnrolledStudents: studentId }]),
      }),
      expect.objectContaining({
        $pull: expect.objectContaining({ preEnrolledStudents: studentId }),
      }),
    );
    expect(mockRentalModel.updateMany).toHaveBeenCalledWith(
      { reservedByStudent: studentId, status: RentalStatus.RESERVED },
      {
        $set: {
          status: RentalStatus.AVAILABLE,
          reservedByStudent: null,
          reservedAt: null,
        },
      },
    );
    expect(mockTournamentCategoryModel.updateMany).toHaveBeenCalledWith(
      {
        'entries.players': {
          $elemMatch: {
            source: TournamentPlayerSource.STUDENT,
            refId: studentId.toString(),
          },
        },
      },
      expect.any(Object),
    );
    expect(MockStudentModel.deleteOne).toHaveBeenCalledWith({ _id: studentId });
  });

  it('deve gravar log de auditoria com origem admin ao criar aluno', async () => {
    MockStudentModel.findOne
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(null) });

    await service.create({
      name: 'Mariana Souza',
      phone: '(21) 98888-1234',
      email: 'Mariana@Volei.com',
      level: StudentLevel.INICIANTE_PLUS,
      gender: StudentGender.FEMININO,
    });

    expect(mockRegistrationLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId,
        userId: null,
        studentName: 'Mariana Souza',
        email: 'mariana@volei.com',
        source: StudentRegistrationSource.ADMIN,
      }),
    );
  });

  it('deve mesclar logs de auditoria (inclusive removidos) com legados sem duplicar e filtrar por origem/busca', async () => {
    const existingLoggedId = new Types.ObjectId();
    const deletedLoggedId = new Types.ObjectId();
    const legacyGoogleId = new Types.ObjectId();
    const legacyEmailId = new Types.ObjectId();
    const legacyAdminId = new Types.ObjectId();

    mockRegistrationLogModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId(),
              studentId: deletedLoggedId,
              studentName: 'Aluno Excluído',
              email: 'excluido@volei.com',
              phone: '(21) 91111-1111',
              level: StudentLevel.INICIANTE,
              gender: StudentGender.MASCULINO,
              source: StudentRegistrationSource.SITE_EMAIL,
              registeredAt: new Date('2026-12-22T15:00:00.000Z'),
            },
            {
              _id: new Types.ObjectId(),
              studentId: existingLoggedId,
              studentName: 'Aluno Logado',
              email: 'logado@volei.com',
              phone: '(21) 92222-2222',
              level: StudentLevel.INTERMEDIARIO,
              gender: StudentGender.FEMININO,
              source: StudentRegistrationSource.ADMIN,
              registeredAt: new Date('2026-12-21T15:00:00.000Z'),
            },
          ]),
        }),
      }),
    });

    MockStudentModel.find.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([
          {
            _id: existingLoggedId,
            name: 'Aluno Logado',
            email: 'logado@volei.com',
            phone: '(21) 92222-2222',
            level: StudentLevel.INTERMEDIARIO,
            gender: StudentGender.FEMININO,
            createdAt: new Date('2026-12-21T14:00:00.000Z'),
          },
          {
            _id: legacyGoogleId,
            name: 'Legado Google',
            email: 'google@volei.com',
            phone: '(21) 93333-3333',
            level: StudentLevel.AVANCADO,
            gender: StudentGender.MASCULINO,
            createdAt: new Date('2026-12-20T12:00:00.000Z'),
          },
          {
            _id: legacyEmailId,
            name: 'Legado Email',
            email: 'email@volei.com',
            phone: '(21) 94444-4444',
            level: StudentLevel.INICIANTE,
            gender: StudentGender.FEMININO,
            createdAt: new Date('2026-12-19T12:00:00.000Z'),
          },
          {
            _id: legacyAdminId,
            name: 'Legado Admin',
            email: '',
            phone: '(21) 95555-5555',
            level: StudentLevel.INICIANTE_PLUS,
            gender: StudentGender.MASCULINO,
            createdAt: new Date('2026-12-18T12:00:00.000Z'),
          },
        ]),
      }),
    });

    mockUserModel.find.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              student: legacyGoogleId,
              email: 'google@volei.com',
              googleId: 'g-123',
              createdAt: new Date('2026-12-20T13:00:00.000Z'),
            },
            {
              student: legacyEmailId,
              email: 'email@volei.com',
              createdAt: new Date('2026-12-19T13:00:00.000Z'),
            },
          ]),
        }),
      }),
    });

    const all = await service.findRegistrationLogs();
    expect(all).toHaveLength(5);
    expect(all.map((item) => item.studentName)).toEqual([
      'Aluno Excluído',
      'Aluno Logado',
      'Legado Google',
      'Legado Email',
      'Legado Admin',
    ]);
    expect(all[0].studentExists).toBe(false);
    expect(all[1].isLegacy).toBe(false);
    expect(all[2].source).toBe(StudentRegistrationSource.SITE_GOOGLE);
    expect(all[3].source).toBe(StudentRegistrationSource.SITE_EMAIL);
    expect(all[4].source).toBe(StudentRegistrationSource.ADMIN);

    const onlyGoogle = await service.findRegistrationLogs({
      source: StudentRegistrationSource.SITE_GOOGLE,
    });
    expect(onlyGoogle).toHaveLength(1);
    expect(onlyGoogle[0].studentName).toBe('Legado Google');

    const bySearch = await service.findRegistrationLogs({ search: 'excluído' });
    expect(bySearch).toHaveLength(1);
    expect(bySearch[0].email).toBe('excluido@volei.com');
  });

  it('deve salvar PAR-Q formatando CPF, calculando hasMedicalRisk/referenceYear e arquivando versões anteriores no histórico', async () => {
    const basePayload = {
      fullName: '  Ana Clara  ',
      phone: ' (21) 98888-0000 ',
      cpf: '12345678901',
      birthDate: '1998-05-14',
      isMinor: false,
      emergencyContactName: '  Carlos Clara ',
      emergencyContactPhone: ' (21) 97777-0000 ',
      heartOrBloodPressureIssue: false,
      chestPainDuringActivity: false,
      chestPainLastMonth: false,
      boneOrJointIssue: false,
      dizzinessOrLossOfConsciousness: false,
      continuousMedication: false,
      continuousMedicalTreatment: false,
      heartOrPressureTreatment: false,
      surgeryAffectingActivity: false,
      otherMedicalReason: false,
      declarationAccepted: true,
    };

    const studentDoc = {
      _id: studentId,
      name: 'Ana Clara',
      phone: '(21) 98888-0000',
      parq: null as StudentParq | null,
      parqHistory: [] as StudentParq[],
      save: vi.fn().mockImplementation(async function (this: unknown) {
        return this;
      }),
    };

    MockStudentModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) });

    const safeResult = await service.submitMyParq(
      studentId.toString(),
      basePayload,
    );
    expect(safeResult.fullName).toBe('Ana Clara');
    expect(safeResult.phone).toBe('(21) 98888-0000');
    expect(safeResult.cpf).toBe('123.456.789-01');
    expect(safeResult.emergencyContactName).toBe('Carlos Clara');
    expect(safeResult.hasMedicalRisk).toBe(false);
    expect(safeResult.submittedAt).toBeInstanceOf(Date);
    expect(safeResult.referenceYear).toBeGreaterThanOrEqual(2026);
    expect(studentDoc.parqHistory).toHaveLength(0);

    const riskResult = await service.submitMyParq(studentId.toString(), {
      ...basePayload,
      boneOrJointIssue: true,
    });
    expect(riskResult.hasMedicalRisk).toBe(true);
    expect(studentDoc.parqHistory).toHaveLength(1);
    expect(studentDoc.parqHistory[0].hasMedicalRisk).toBe(false);
    expect(studentDoc.parqHistory[0].fullName).toBe('Ana Clara');

    await expect(
      service.submitMyParq(studentId.toString(), {
        ...basePayload,
        birthDate: '2026-02-30',
      }),
    ).rejects.toThrow('Data de nascimento inválida.');
  });

  it('deve ocultar parq.cpf e parqHistory[].cpf para professor/recepção, exibir para admin e sinalizar renovação anual', async () => {
    const currentYearParq: StudentParq = {
      referenceYear: 2026,
      fullName: 'João Silva',
      phone: '(21) 99999-1111',
      cpf: '111.222.333-44',
      birthDate: '1995-03-10',
      isMinor: false,
      emergencyContactName: 'Maria Silva',
      emergencyContactPhone: '(21) 99999-2222',
      heartOrBloodPressureIssue: false,
      chestPainDuringActivity: false,
      chestPainLastMonth: false,
      boneOrJointIssue: true,
      dizzinessOrLossOfConsciousness: false,
      continuousMedication: false,
      continuousMedicalTreatment: false,
      heartOrPressureTreatment: false,
      surgeryAffectingActivity: false,
      otherMedicalReason: false,
      declarationAccepted: true,
      hasMedicalRisk: true,
      submittedAt: new Date('2026-12-22T12:00:00.000Z'),
    };
    const previousYearParq: StudentParq = Object.assign({}, currentYearParq, {
      referenceYear: 2025,
      boneOrJointIssue: false,
      hasMedicalRisk: false,
      submittedAt: new Date('2025-06-10T12:00:00.000Z'),
    });

    const studentDoc = {
      _id: studentId,
      name: 'João Silva',
      phone: '(21) 99999-1111',
      parq: currentYearParq,
      parqHistory: [previousYearParq],
      toObject: () => ({
        _id: studentId,
        name: 'João Silva',
        phone: '(21) 99999-1111',
        parq: currentYearParq,
        parqHistory: [previousYearParq],
      }),
    };

    MockStudentModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([studentDoc]),
      }),
    });

    const listCoach = await service.findAll(undefined, UserRole.COACH);
    expect((listCoach[0].parq as Record<string, unknown>).cpf).toBeUndefined();
    expect(
      (listCoach[0].parqHistory as Array<Record<string, unknown>>)[0].cpf,
    ).toBeUndefined();

    const listCoord = await service.findAll(undefined, UserRole.COORDINATOR);
    expect((listCoord[0].parq as Record<string, unknown>).cpf).toBeUndefined();
    expect(
      (listCoord[0].parqHistory as Array<Record<string, unknown>>)[0].cpf,
    ).toBeUndefined();

    const listAdmin = await service.findAll(undefined, UserRole.ADMIN);
    expect((listAdmin[0].parq as Record<string, unknown>).cpf).toBe(
      '111.222.333-44',
    );
    expect(
      (listAdmin[0].parqHistory as Array<Record<string, unknown>>)[0].cpf,
    ).toBe('111.222.333-44');

    MockStudentModel.findById
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(studentDoc) })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue({
          ...studentDoc,
          parq: previousYearParq,
          parqHistory: [],
        }),
      });

    const parqCoach = await service.getStudentParq(
      studentId.toString(),
      UserRole.COACH,
    );
    expect(parqCoach.cpfHidden).toBe(true);
    expect(parqCoach.parq?.cpf).toBeUndefined();
    expect(parqCoach.parqHistory).toHaveLength(1);
    expect(parqCoach.parqHistory[0].cpf).toBeUndefined();
    expect(parqCoach.needsAnnualRenewal).toBe(false);

    const parqCoord = await service.getStudentParq(
      studentId.toString(),
      UserRole.COORDINATOR,
    );
    expect(parqCoord.cpfHidden).toBe(true);
    expect(parqCoord.parq?.cpf).toBeUndefined();
    expect(parqCoord.parqHistory[0].cpf).toBeUndefined();

    const parqAdmin = await service.getStudentParq(
      studentId.toString(),
      UserRole.ADMIN,
    );
    expect(parqAdmin.cpfHidden).toBe(false);
    expect(parqAdmin.parq?.cpf).toBe('111.222.333-44');
    expect(parqAdmin.parqHistory[0].cpf).toBe('111.222.333-44');

    const ownExpired = await service.getMyParq(studentId.toString());
    expect(ownExpired.needsAnnualRenewal).toBe(true);
  });

  it('deve validar CPF e campos obrigatórios no SubmitParqDto', async () => {
    const payload = {
      fullName: 'Ana Clara',
      phone: '(21) 98888-0000',
      cpf: '123.456.789-01',
      birthDate: '1998-05-14',
      isMinor: false,
      emergencyContactName: 'Carlos Clara',
      emergencyContactPhone: '(21) 97777-0000',
      heartOrBloodPressureIssue: false,
      chestPainDuringActivity: false,
      chestPainLastMonth: false,
      boneOrJointIssue: false,
      dizzinessOrLossOfConsciousness: false,
      continuousMedication: false,
      continuousMedicalTreatment: false,
      heartOrPressureTreatment: false,
      surgeryAffectingActivity: false,
      otherMedicalReason: false,
      declarationAccepted: true,
    };
    const valid = plainToInstance(SubmitParqDto, payload);
    expect(await validate(valid)).toHaveLength(0);

    const invalidCpf = plainToInstance(SubmitParqDto, {
      ...payload,
      cpf: '12345',
    });
    expect((await validate(invalidCpf)).length).toBeGreaterThan(0);

    const missingFields = plainToInstance(SubmitParqDto, {
      fullName: '',
      cpf: '123.456.789-01',
    });
    expect((await validate(missingFields)).length).toBeGreaterThan(0);
  });
});
