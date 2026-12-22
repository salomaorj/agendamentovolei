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

  const mockBookingModel = {
    updateMany: vi.fn(),
  };
  const mockUserModel = {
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

    MockStudentModel.deleteOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    mockBookingModel.updateMany.mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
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
});
