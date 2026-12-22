import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { GoogleRegisterDto } from './dto/google-register.dto.js';
import { User, UserRole } from './schemas/user.schema.js';
import {
  Student,
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationSource,
} from '../students/schemas/student-registration-log.schema.js';
import { Booking } from '../bookings/schemas/booking.schema.js';
import { CourtRental, RentalStatus } from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentPlayerSource,
} from '../tournaments/schemas/tournament-category.schema.js';

describe('AuthService (Google OAuth)', () => {
  let service: AuthService;

  const userId = new Types.ObjectId();
  const studentId = new Types.ObjectId();

  const savedUserDocs: Array<Record<string, unknown>> = [];
  const savedStudentDocs: Array<Record<string, unknown>> = [];

  class MockUserModel {
    static find = vi.fn();
    static findOne = vi.fn();
    static findById = vi.fn();
    static countDocuments = vi.fn();
    static deleteOne = vi.fn();
    static deleteMany = vi.fn();
    static updateMany = vi.fn();

    _id = userId;
    name: string;
    email: string;
    passwordHash: string | null;
    hasPassword: boolean;
    googleId?: string;
    role: UserRole;
    student: Types.ObjectId | null;
    active: boolean;
    tokenVersion: number;

    constructor(data: Record<string, unknown>) {
      this.name = typeof data.name === 'string' ? data.name : '';
      this.email = typeof data.email === 'string' ? data.email : '';
      this.passwordHash = (data.passwordHash as string | null) ?? null;
      this.hasPassword = data.hasPassword !== false;
      this.googleId = data.googleId as string | undefined;
      this.role = (data.role as UserRole) ?? UserRole.STUDENT;
      this.student = (data.student as Types.ObjectId | null) ?? null;
      this.active = data.active !== false;
      this.tokenVersion = Number(data.tokenVersion ?? 0);
    }

    save = vi.fn().mockImplementation(async () => {
      savedUserDocs.push({
        _id: this._id,
        name: this.name,
        email: this.email,
        passwordHash: this.passwordHash,
        hasPassword: this.hasPassword,
        googleId: this.googleId,
        role: this.role,
        student: this.student,
        active: this.active,
        tokenVersion: this.tokenVersion,
      });
      return this;
    });
  }

  class MockStudentModel {
    static find = vi.fn();
    static findOne = vi.fn();
    static findById = vi.fn();
    static deleteMany = vi.fn();

    _id = studentId;
    name: string;
    phone: string;
    email: string;
    level: StudentLevel;
    gender: StudentGender | null;
    active: boolean;

    constructor(data: Record<string, unknown>) {
      this.name = typeof data.name === 'string' ? data.name : '';
      this.phone = typeof data.phone === 'string' ? data.phone : '';
      this.email = typeof data.email === 'string' ? data.email : '';
      this.level = (data.level as StudentLevel) ?? StudentLevel.INICIANTE;
      this.gender = (data.gender as StudentGender | null) ?? null;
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
        active: this.active,
      });
      return this;
    });
  }

  const mockRegistrationLogModel = { create: vi.fn() };
  const mockBookingModel = { updateMany: vi.fn() };
  const mockRentalModel = { updateMany: vi.fn() };
  const mockTournamentCategoryModel = { updateMany: vi.fn() };

  const mockJwtService = {
    signAsync: vi.fn(),
    verifyAsync: vi.fn(),
  };

  const mockConfigService = {
    get: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    savedUserDocs.length = 0;
    savedStudentDocs.length = 0;

    MockUserModel.find.mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });
    MockUserModel.deleteOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    MockUserModel.deleteMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    MockUserModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
    });
    MockStudentModel.find.mockReturnValue({
      select: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
    });
    MockStudentModel.deleteMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    mockRegistrationLogModel.create.mockResolvedValue({});
    mockBookingModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockRentalModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    mockTournamentCategoryModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: MockUserModel },
        { provide: getModelToken(Student.name), useValue: MockStudentModel },
        {
          provide: getModelToken(StudentRegistrationLog.name),
          useValue: mockRegistrationLogModel,
        },
        { provide: getModelToken(Booking.name), useValue: mockBookingModel },
        { provide: getModelToken(CourtRental.name), useValue: mockRentalModel },
        {
          provide: getModelToken(TournamentCategory.name),
          useValue: mockTournamentCategoryModel,
        },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('deve retornar enabled=false quando GOOGLE_CLIENT_ID não estiver configurado', async () => {
    mockConfigService.get.mockReturnValue('');
    expect(service.getGoogleConfig()).toEqual({ enabled: false, clientId: '' });

    await expect(service.loginWithGoogle('fake-token')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('deve autenticar usuário existente via Google e vincular googleId', async () => {
    mockConfigService.get.mockReturnValue('client-id.apps.googleusercontent.com');
    vi.spyOn(
      service as unknown as {
        verifyGoogleIdToken: (
          token: string,
          clientId: string,
        ) => Promise<{ googleId: string; email: string; name: string }>;
      },
      'verifyGoogleIdToken',
    ).mockResolvedValue({
      googleId: 'google-sub-123',
      email: 'ana@gmail.com',
      name: 'Ana Silva',
    });

    const existingUser = {
      _id: userId,
      name: 'Ana Silva',
      email: 'ana@gmail.com',
      role: UserRole.STUDENT,
      student: studentId,
      active: true,
      hasPassword: true,
      googleId: undefined as string | undefined,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const existingStudent = {
      _id: studentId,
      name: 'Ana Silva',
      phone: '(21) 99999-8888',
      email: 'ana@gmail.com',
      level: StudentLevel.INTERMEDIARIO,
      active: true,
    };

    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(existingUser),
    });
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(existingStudent),
    });
    mockJwtService.signAsync.mockResolvedValueOnce('jwt-access-token');

    const result = await service.loginWithGoogle('valid-google-token');

    expect(existingUser.googleId).toBe('google-sub-123');
    expect(existingUser.save).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('authenticated');
    if (result.status === 'authenticated') {
      expect(result.accessToken).toBe('jwt-access-token');
      expect(result.user.email).toBe('ana@gmail.com');
    }
  });

  it('deve exigir telefone e nível (needs_registration) para novo aluno via Google', async () => {
    mockConfigService.get.mockReturnValue('client-id.apps.googleusercontent.com');
    vi.spyOn(
      service as unknown as {
        verifyGoogleIdToken: (
          token: string,
          clientId: string,
        ) => Promise<{ googleId: string; email: string; name: string }>;
      },
      'verifyGoogleIdToken',
    ).mockResolvedValue({
      googleId: 'google-sub-new',
      email: 'novo@gmail.com',
      name: 'Carlos Pereira',
    });

    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockJwtService.signAsync.mockResolvedValueOnce('temp-reg-token');

    const result = await service.loginWithGoogle('valid-google-token');

    expect(result).toEqual({
      status: 'needs_registration',
      registrationToken: 'temp-reg-token',
      profile: {
        name: 'Carlos Pereira',
        email: 'novo@gmail.com',
        phone: '',
        level: StudentLevel.INICIANTE,
        gender: null,
      },
    });
  });

  it('deve concluir cadastro de novo aluno via Google salvando telefone e nível obrigatórios', async () => {
    mockJwtService.verifyAsync.mockResolvedValueOnce({
      purpose: 'google-registration',
      googleId: 'google-sub-new',
      email: 'novo@gmail.com',
      name: 'Carlos Pereira',
    });
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockJwtService.signAsync.mockResolvedValueOnce('jwt-new-student');

    const res = await service.completeGoogleRegistration({
      registrationToken: 'temp-reg-token',
      name: 'Carlos Pereira',
      phone: '(21) 98888-7777',
      level: StudentLevel.INTERMEDIARIO_PLUS,
      gender: StudentGender.MASCULINO,
    });

    expect(savedStudentDocs).toHaveLength(1);
    expect(savedStudentDocs[0]).toMatchObject({
      name: 'Carlos Pereira',
      phone: '(21) 98888-7777',
      email: 'novo@gmail.com',
      level: StudentLevel.INTERMEDIARIO_PLUS,
      gender: StudentGender.MASCULINO,
    });
    expect(savedUserDocs).toHaveLength(1);
    expect(savedUserDocs[0]).toMatchObject({
      email: 'novo@gmail.com',
      googleId: 'google-sub-new',
      passwordHash: null,
      hasPassword: false,
      role: UserRole.STUDENT,
    });
    expect(res.accessToken).toBe('jwt-new-student');
    expect(res.user.hasPassword).toBe(false);
    expect(res.user.student?.gender).toBe(StudentGender.MASCULINO);
  });

  it('deve rejeitar login por senha em conta criada apenas com Google', async () => {
    MockUserModel.findOne.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: userId,
          email: 'googleonly@gmail.com',
          passwordHash: null,
          hasPassword: false,
          active: true,
        }),
      }),
    });

    await expect(
      service.login({
        email: 'googleonly@gmail.com',
        password: 'any-password',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('deve rejeitar cadastro Google sem telefone preenchido', async () => {
    mockJwtService.verifyAsync.mockResolvedValueOnce({
      purpose: 'google-registration',
      googleId: 'google-sub-new',
      email: 'novo@gmail.com',
      name: 'Carlos Pereira',
    });

    await expect(
      service.completeGoogleRegistration({
        registrationToken: 'temp-reg-token',
        name: 'Carlos Pereira',
        phone: '   ',
        level: StudentLevel.INICIANTE,
        gender: StudentGender.MASCULINO,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve permitir ao admin alterar diretamente a senha de um professor ou coordenador', async () => {
    const coachDoc = {
      _id: userId,
      name: 'Prof. Marcos',
      email: 'marcos@volei.com',
      role: UserRole.COACH,
      passwordHash: 'old-hash',
      hasPassword: true,
      active: true,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(coachDoc),
      }),
    });

    const result = await service.adminResetUserPassword(userId.toString(), {
      newPassword: 'novaSenha123',
      confirmPassword: 'novaSenha123',
    });

    expect(result).toEqual({ updated: true, accountCreated: false });
    expect(coachDoc.passwordHash).not.toBe('old-hash');
    expect(coachDoc.hasPassword).toBe(true);
    expect(coachDoc.save).toHaveBeenCalledTimes(1);
  });

  it('deve rejeitar alteração quando senha e confirmação não conferem', async () => {
    await expect(
      service.adminResetUserPassword(userId.toString(), {
        newPassword: 'novaSenha123',
        confirmPassword: 'outraSenha456',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar alteração de senha de administrador pela rota administrativa de terceiros', async () => {
    MockUserModel.findById.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: userId,
          role: UserRole.ADMIN,
        }),
      }),
    });

    await expect(
      service.adminResetUserPassword(userId.toString(), {
        newPassword: 'novaSenha123',
        confirmPassword: 'novaSenha123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve criar conta de acesso para aluno com e-mail que ainda não tinha usuário ao definir senha', async () => {
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: studentId,
        name: 'Bianca Alves',
        email: 'bianca@volei.com',
        phone: '(21) 99999-1111',
        level: StudentLevel.INICIANTE,
        active: true,
      }),
    });
    MockUserModel.findOne
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(null),
        }),
      })
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(null),
        }),
      });

    const result = await service.adminResetStudentPassword(
      studentId.toString(),
      {
        newPassword: 'senhaAluno123',
        confirmPassword: 'senhaAluno123',
      },
    );

    expect(result).toEqual({ updated: true, accountCreated: true });
    expect(savedUserDocs).toHaveLength(1);
    expect(savedUserDocs[0]).toMatchObject({
      email: 'bianca@volei.com',
      role: UserRole.STUDENT,
      hasPassword: true,
      student: studentId,
    });
  });

  it('deve rejeitar definição de senha para aluno sem e-mail cadastrado', async () => {
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: studentId,
        name: 'Aluno Sem Email',
        email: '',
        phone: '(21) 99999-2222',
        level: StudentLevel.INICIANTE,
        active: true,
      }),
    });
    MockUserModel.findOne.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(null),
      }),
    });

    await expect(
      service.adminResetStudentPassword(studentId.toString(), {
        newPassword: 'senhaAluno123',
        confirmPassword: 'senhaAluno123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve permitir ao admin alterar diretamente o e-mail de um professor sem vínculo Google', async () => {
    const coachDoc = {
      _id: userId,
      name: 'Prof. Marcos',
      email: 'marcos.antigo@volei.com',
      role: UserRole.COACH,
      googleId: undefined,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(coachDoc),
    });
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });

    const result = await service.adminUpdateUserEmail(userId.toString(), {
      email: '  Marcos.Novo@Volei.com  ',
    });

    expect(result).toEqual({ updated: true, email: 'marcos.novo@volei.com' });
    expect(coachDoc.email).toBe('marcos.novo@volei.com');
    expect(coachDoc.save).toHaveBeenCalledTimes(1);
  });

  it('deve bloquear alteração de e-mail em conta vinculada ao Google', async () => {
    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        email: 'google@gmail.com',
        role: UserRole.STUDENT,
        googleId: 'google-sub-999',
      }),
    });

    await expect(
      service.adminUpdateUserEmail(userId.toString(), {
        email: 'outro@volei.com',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve rejeitar alteração de e-mail quando o novo endereço já estiver em uso', async () => {
    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        email: 'prof@volei.com',
        role: UserRole.COACH,
        googleId: undefined,
      }),
    });
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    });

    await expect(
      service.adminUpdateUserEmail(userId.toString(), {
        email: 'existente@volei.com',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve sincronizar e-mail no aluno e no usuário vinculado quando não for conta Google', async () => {
    const studentDoc = {
      _id: studentId,
      name: 'Joana',
      email: 'joana.antigo@volei.com',
      save: vi.fn().mockResolvedValue(undefined),
    };
    const linkedUser = {
      _id: userId,
      email: 'joana.antigo@volei.com',
      role: UserRole.STUDENT,
      student: studentId,
      googleId: undefined,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(studentDoc),
    });
    MockUserModel.findOne
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(linkedUser),
      })
      .mockReturnValueOnce({
        exec: vi.fn().mockResolvedValue(null),
      });

    const result = await service.adminUpdateStudentEmail(studentId.toString(), {
      email: 'joana.novo@volei.com',
    });

    expect(result).toEqual({ updated: true, email: 'joana.novo@volei.com' });
    expect(studentDoc.email).toBe('joana.novo@volei.com');
    expect(linkedUser.email).toBe('joana.novo@volei.com');
    expect(studentDoc.save).toHaveBeenCalledTimes(1);
    expect(linkedUser.save).toHaveBeenCalledTimes(1);
  });

  it('deve bloquear alteração de e-mail de aluno vinculado ao Google', async () => {
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: studentId,
        name: 'Joana Google',
        email: 'joana@gmail.com',
      }),
    });
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        email: 'joana@gmail.com',
        role: UserRole.STUDENT,
        student: studentId,
        googleId: 'google-sub-student',
      }),
    });

    await expect(
      service.adminUpdateStudentEmail(studentId.toString(), {
        email: 'outro@volei.com',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve atualizar parcialmente as preferências de WhatsApp do aluno preservando as demais', async () => {
    const studentDoc = {
      _id: studentId,
      name: 'Joana',
      active: true,
      whatsappNotifications: {
        waitlistPromoted: true,
        coachChanged: true,
        classCancelled: true,
        checkinOpened: true,
        enrollmentChanged: true,
      },
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        role: UserRole.STUDENT,
        student: studentId,
        active: true,
      }),
    });
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(studentDoc),
    });

    const result = await service.updateMyWhatsAppNotifications(
      userId.toString(),
      {
        checkinOpened: false,
        coachChanged: false,
      },
    );

    expect(result).toEqual({
      updated: true,
      whatsappNotifications: {
        waitlistPromoted: true,
        coachChanged: false,
        classCancelled: true,
        checkinOpened: false,
        enrollmentChanged: true,
      },
    });
    expect(studentDoc.save).toHaveBeenCalledTimes(1);
  });

  it('deve rejeitar atualização de preferências de WhatsApp para perfis não-aluno', async () => {
    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        role: UserRole.COACH,
        student: null,
        active: true,
      }),
    });

    await expect(
      service.updateMyWhatsAppNotifications(userId.toString(), {
        classCancelled: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve atualizar o sexo (gender) no perfil do aluno autenticado', async () => {
    const studentDoc = {
      _id: studentId,
      name: 'Joana',
      gender: null as StudentGender | null,
      active: true,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        role: UserRole.STUDENT,
        student: studentId,
        active: true,
      }),
    });
    MockStudentModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(studentDoc),
    });

    const result = await service.updateMyProfile(userId.toString(), {
      gender: StudentGender.FEMININO,
    });

    expect(result).toEqual({
      updated: true,
      gender: StudentGender.FEMININO,
    });
    expect(studentDoc.gender).toBe(StudentGender.FEMININO);
    expect(studentDoc.save).toHaveBeenCalledTimes(1);
  });

  it('deve rejeitar atualização de perfil de aluno para perfis não-aluno', async () => {
    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: userId,
        role: UserRole.COACH,
        student: null,
        active: true,
      }),
    });

    await expect(
      service.updateMyProfile(userId.toString(), {
        gender: StudentGender.MASCULINO,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve exigir gender válido (Masculino ou Feminino) em RegisterDto e GoogleRegisterDto', async () => {
    const validRegister = {
      name: 'Ana Clara Silva',
      email: 'ana@email.com',
      password: 'minhasenha123',
      phone: '(21) 99999-9999',
      level: StudentLevel.INICIANTE,
    };
    const validGoogle = {
      registrationToken: 'temp-reg-token',
      name: 'Ana Clara Silva',
      phone: '(21) 99999-9999',
      level: StudentLevel.INICIANTE,
    };

    for (const gender of [StudentGender.MASCULINO, StudentGender.FEMININO]) {
      expect(
        await validate(plainToInstance(RegisterDto, { ...validRegister, gender })),
      ).toHaveLength(0);
      expect(
        await validate(
          plainToInstance(GoogleRegisterDto, { ...validGoogle, gender }),
        ),
      ).toHaveLength(0);
    }

    for (const invalid of [undefined, null, '', 'Outro']) {
      const regPayload = {
        ...validRegister,
        ...(invalid !== undefined ? { gender: invalid } : {}),
      };
      const googlePayload = {
        ...validGoogle,
        ...(invalid !== undefined ? { gender: invalid } : {}),
      };
      expect(
        (await validate(plainToInstance(RegisterDto, regPayload))).length,
      ).toBeGreaterThan(0);
      expect(
        (await validate(plainToInstance(GoogleRegisterDto, googlePayload))).length,
      ).toBeGreaterThan(0);
    }
  });

  it('deve alterar perfil de professor para recepção e incrementar tokenVersion', async () => {
    const coachDoc = {
      _id: userId,
      name: 'Prof. Marcos',
      email: 'marcos@volei.com',
      role: UserRole.COACH,
      student: null as Types.ObjectId | null,
      active: true,
      tokenVersion: 2,
      save: vi.fn().mockResolvedValue(undefined),
    };
    const actingAdminId = new Types.ObjectId();

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(coachDoc),
    });

    const result = await service.adminUpdateUserRole(
      userId.toString(),
      { role: UserRole.COORDINATOR },
      actingAdminId.toString(),
    );

    expect(result).toEqual({
      userId: userId.toString(),
      role: UserRole.COORDINATOR,
      previousRole: UserRole.COACH,
      studentId: null,
    });
    expect(coachDoc.role).toBe(UserRole.COORDINATOR);
    expect(coachDoc.tokenVersion).toBe(3);
    expect(coachDoc.save).toHaveBeenCalledTimes(1);
  });

  it('deve converter professor para aluno criando cadastro quando não existir e exigir telefone/sexo', async () => {
    const actingAdminId = new Types.ObjectId();
    const coachDoc = {
      _id: userId,
      name: 'Prof. Carla',
      email: 'carla@volei.com',
      role: UserRole.COACH,
      student: null as Types.ObjectId | null,
      active: true,
      tokenVersion: 0,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(coachDoc),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });

    await expect(
      service.adminUpdateUserRole(
        userId.toString(),
        { role: UserRole.STUDENT },
        actingAdminId.toString(),
      ),
    ).rejects.toThrow(BadRequestException);

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(coachDoc),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });

    const res = await service.adminUpdateUserRole(
      userId.toString(),
      {
        role: UserRole.STUDENT,
        phone: '(21) 99999-8888',
        level: StudentLevel.INTERMEDIARIO,
        gender: StudentGender.FEMININO,
      },
      actingAdminId.toString(),
    );

    expect(savedStudentDocs).toHaveLength(1);
    expect(savedStudentDocs[0]).toMatchObject({
      name: 'Prof. Carla',
      email: 'carla@volei.com',
      phone: '(21) 99999-8888',
      level: StudentLevel.INTERMEDIARIO,
      gender: StudentGender.FEMININO,
      active: true,
    });
    expect(res).toEqual({
      userId: userId.toString(),
      role: UserRole.STUDENT,
      previousRole: UserRole.COACH,
      studentId: studentId.toString(),
    });
    expect(coachDoc.student).toEqual(studentId);
    expect(coachDoc.tokenVersion).toBe(1);
  });

  it('deve reutilizar cadastro de aluno existente por e-mail ao converter para aluno', async () => {
    const actingAdminId = new Types.ObjectId();
    const existingStudent = {
      _id: studentId,
      name: 'Carla',
      email: 'carla@volei.com',
      phone: '(21) 98888-7777',
      level: StudentLevel.AVANCADO,
      gender: StudentGender.FEMININO,
      active: false,
      save: vi.fn().mockResolvedValue(undefined),
    };
    const coachDoc = {
      _id: userId,
      name: 'Carla',
      email: 'carla@volei.com',
      role: UserRole.COACH,
      student: null as Types.ObjectId | null,
      active: true,
      tokenVersion: 0,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(coachDoc),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(existingStudent),
    });

    const res = await service.adminUpdateUserRole(
      userId.toString(),
      { role: UserRole.STUDENT },
      actingAdminId.toString(),
    );

    expect(savedStudentDocs).toHaveLength(0);
    expect(existingStudent.active).toBe(true);
    expect(existingStudent.save).toHaveBeenCalledTimes(1);
    expect(res.studentId).toBe(studentId.toString());
    expect(coachDoc.role).toBe(UserRole.STUDENT);
  });

  it('deve bloquear auto-alteração de perfil e alteração do único administrador ativo', async () => {
    const actingAdminId = new Types.ObjectId();

    await expect(
      service.adminUpdateUserRole(
        actingAdminId.toString(),
        { role: UserRole.COACH },
        actingAdminId.toString(),
      ),
    ).rejects.toThrow(BadRequestException);

    const targetAdminDoc = {
      _id: userId,
      name: 'Outro Admin',
      email: 'admin2@volei.com',
      role: UserRole.ADMIN,
      student: null as Types.ObjectId | null,
      active: true,
      tokenVersion: 1,
      save: vi.fn().mockResolvedValue(undefined),
    };

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(targetAdminDoc),
    });
    MockUserModel.countDocuments.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(0),
    });

    await expect(
      service.adminUpdateUserRole(
        userId.toString(),
        { role: UserRole.COACH },
        actingAdminId.toString(),
      ),
    ).rejects.toThrow(BadRequestException);

    MockUserModel.findById.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(targetAdminDoc),
    });
    MockUserModel.countDocuments.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(1),
    });

    const res = await service.adminUpdateUserRole(
      userId.toString(),
      { role: UserRole.COACH },
      actingAdminId.toString(),
    );

    expect(res.role).toBe(UserRole.COACH);
    expect(res.previousRole).toBe(UserRole.ADMIN);
    expect(targetAdminDoc.tokenVersion).toBe(2);
  });

  it('deve purgar usuário inativo/órfão, aluno e referências pelo e-mail em adminPurgeUserByEmail', async () => {
    const actingAdminId = new Types.ObjectId();
    const orphanUserId = new Types.ObjectId();
    const relatedStudentId = new Types.ObjectId();

    MockUserModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([
        {
          _id: orphanUserId,
          email: 'gabrielaraujoc96@gmail.com',
          role: UserRole.STUDENT,
          student: null,
          active: false,
        },
      ]),
    });
    MockStudentModel.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([{ _id: relatedStudentId }]),
      }),
    });

    const result = await service.adminPurgeUserByEmail(
      { email: '  GabrielAraujoC96@gmail.com ' },
      actingAdminId.toString(),
    );

    expect(result).toEqual({
      deleted: true,
      email: 'gabrielaraujoc96@gmail.com',
      deletedUsers: 2,
      deletedStudents: 1,
      cleanedBookings: 1,
      cleanedRentals: 2,
      cleanedTournamentCategories: 2,
    });
    expect(MockUserModel.deleteMany).toHaveBeenCalledWith({
      _id: { $in: [orphanUserId] },
    });
    expect(MockStudentModel.deleteMany).toHaveBeenCalledWith({
      _id: { $in: [relatedStudentId] },
    });
    expect(mockBookingModel.updateMany).toHaveBeenCalledTimes(1);
    expect(mockRentalModel.updateMany).toHaveBeenCalledTimes(2);
    expect(mockTournamentCategoryModel.updateMany).toHaveBeenCalledTimes(2);
    expect(mockTournamentCategoryModel.updateMany).toHaveBeenCalledWith(
      {
        'entries.players': {
          $elemMatch: {
            source: TournamentPlayerSource.STUDENT,
            refId: { $in: [relatedStudentId.toString()] },
          },
        },
      },
      expect.any(Object),
    );
    expect(mockRentalModel.updateMany).toHaveBeenCalledWith(
      {
        reservedByStudent: { $in: [relatedStudentId] },
        status: RentalStatus.RESERVED,
      },
      expect.objectContaining({
        $set: expect.objectContaining({ status: RentalStatus.AVAILABLE }),
      }),
    );
  });

  it('deve bloquear autoexclusão e exclusão do único admin ativo em adminPurgeUserByEmail', async () => {
    const actingAdminId = new Types.ObjectId();
    const otherAdminId = new Types.ObjectId();

    MockUserModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([
        {
          _id: actingAdminId,
          email: 'admin@volei.com',
          role: UserRole.ADMIN,
          student: null,
          active: true,
        },
      ]),
    });

    await expect(
      service.adminPurgeUserByEmail(
        { email: 'admin@volei.com' },
        actingAdminId.toString(),
      ),
    ).rejects.toThrow(BadRequestException);

    MockUserModel.find.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue([
        {
          _id: otherAdminId,
          email: 'admin2@volei.com',
          role: UserRole.ADMIN,
          student: null,
          active: true,
        },
      ]),
    });
    MockUserModel.countDocuments.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(0),
    });

    await expect(
      service.adminPurgeUserByEmail(
        { email: 'admin2@volei.com' },
        actingAdminId.toString(),
      ),
    ).rejects.toThrow(BadRequestException);

    expect(MockUserModel.deleteMany).not.toHaveBeenCalled();
  });

  it('deve limpar aluno com mesmo e-mail ao remover professor em removeCoach', async () => {
    const coachId = new Types.ObjectId();
    const matchedStudentId = new Types.ObjectId();

    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue({
        _id: coachId,
        email: 'prof.joao@volei.com',
        role: UserRole.COACH,
        student: null,
      }),
    });
    MockStudentModel.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([{ _id: matchedStudentId }]),
      }),
    });

    const res = await service.removeCoach(coachId.toString());

    expect(res).toEqual({ deleted: true, id: coachId.toString() });
    expect(MockStudentModel.deleteMany).toHaveBeenCalledWith({
      _id: { $in: [matchedStudentId] },
    });
    expect(mockBookingModel.updateMany).toHaveBeenCalledTimes(1);
    expect(MockUserModel.deleteOne).toHaveBeenCalledWith({ _id: coachId });
  });

  it('deve gravar log de auditoria nos cadastros via e-mail e via Google', async () => {
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockJwtService.signAsync.mockResolvedValueOnce('jwt-email');

    await service.registerStudent({
      name: 'Lucas Mendes',
      email: 'lucas@volei.com',
      password: 'Password123',
      phone: '(21) 99999-0001',
      level: StudentLevel.INICIANTE,
      gender: StudentGender.MASCULINO,
    });

    expect(mockRegistrationLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentName: 'Lucas Mendes',
        email: 'lucas@volei.com',
        source: StudentRegistrationSource.SITE_EMAIL,
      }),
    );

    mockJwtService.verifyAsync.mockResolvedValueOnce({
      purpose: 'google-registration',
      googleId: 'google-sub-42',
      email: 'bia@gmail.com',
      name: 'Bia Rocha',
    });
    MockUserModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    MockStudentModel.findOne.mockReturnValueOnce({
      exec: vi.fn().mockResolvedValue(null),
    });
    mockJwtService.signAsync.mockResolvedValueOnce('jwt-google');

    await service.completeGoogleRegistration({
      registrationToken: 'temp-token',
      name: 'Bia Rocha',
      phone: '(21) 99999-0002',
      level: StudentLevel.INTERMEDIARIO,
      gender: StudentGender.FEMININO,
    });

    expect(mockRegistrationLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentName: 'Bia Rocha',
        email: 'bia@gmail.com',
        source: StudentRegistrationSource.SITE_GOOGLE,
      }),
    );
  });
});
