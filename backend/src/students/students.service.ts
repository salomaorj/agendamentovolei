import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import {
  Student,
  StudentDocument,
  StudentGender,
  StudentLevel,
} from './schemas/student.schema.js';
import {
  StudentRegistrationLog,
  StudentRegistrationLogDocument,
  StudentRegistrationSource,
} from './schemas/student-registration-log.schema.js';
import {
  computeParqHasMedicalRisk,
  getBrasiliaYear,
  resolveParqReferenceYear,
  StudentParq,
} from './schemas/student-parq.schema.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { QueryRegistrationLogDto } from './dto/query-registration-log.dto.js';
import { SubmitParqDto } from './dto/submit-parq.dto.js';
import { User, UserDocument, UserRole } from '../auth/schemas/user.schema.js';
import {
  Booking,
  BookingDocument,
} from '../bookings/schemas/booking.schema.js';
import {
  CourtRental,
  CourtRentalDocument,
  RentalStatus,
} from '../rentals/schemas/rental.schema.js';
import {
  TournamentCategory,
  TournamentCategoryDocument,
  TournamentPlayerSource,
} from '../tournaments/schemas/tournament-category.schema.js';

export interface StudentRegistrationLogView {
  id: string;
  studentId: string | null;
  studentName: string;
  email: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
  source: StudentRegistrationSource;
  registeredAt: string;
  studentExists: boolean;
  isLegacy: boolean;
}

export interface StudentParqOwnResponse {
  studentId: string;
  fullName: string;
  phone: string;
  parq: StudentParq | null;
  parqHistory: StudentParq[];
  currentYear: number;
  needsAnnualRenewal: boolean;
}

export interface StudentParqViewerResponse {
  studentId: string;
  studentName: string;
  phone: string;
  parq: (Omit<StudentParq, 'cpf'> & { cpf?: string }) | null;
  parqHistory: Array<Omit<StudentParq, 'cpf'> & { cpf?: string }>;
  currentYear: number;
  needsAnnualRenewal: boolean;
  cpfHidden: boolean;
}

@Injectable()
export class StudentsService {
  constructor(
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(StudentRegistrationLog.name)
    private readonly registrationLogModel: Model<StudentRegistrationLogDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(CourtRental.name)
    private readonly rentalModel: Model<CourtRentalDocument>,
    @InjectModel(TournamentCategory.name)
    private readonly tournamentCategoryModel: Model<TournamentCategoryDocument>,
  ) {}

  async create(dto: CreateStudentDto): Promise<StudentDocument> {
    const trimmedName = dto.name.trim();
    const trimmedPhone = dto.phone.trim();

    const duplicate = await this.studentModel
      .findOne({
        name: new RegExp(`^${this.escapeRegex(trimmedName)}$`, 'i'),
        phone: trimmedPhone,
      })
      .exec();

    if (duplicate) {
      throw new ConflictException(
        `O aluno "${trimmedName}" com este telefone já está cadastrado.`,
      );
    }

    const created = new this.studentModel({
      name: trimmedName,
      phone: trimmedPhone,
      email: dto.email?.trim() ?? '',
      level: dto.level,
      gender: dto.gender,
      notes: dto.notes?.trim() ?? '',
      active: dto.active ?? true,
    });
    const saved = await created.save();
    try {
      await this.registrationLogModel.create({
        studentId: saved._id,
        userId: null,
        studentName: saved.name,
        email: saved.email.trim().toLowerCase(),
        phone: saved.phone,
        level: saved.level,
        gender: saved.gender ?? null,
        source: StudentRegistrationSource.ADMIN,
        registeredAt: new Date(),
      });
    } catch {
      // Não interrompe o cadastro caso o registro de auditoria falhe
    }
    return saved;
  }

  async findAll(
    filters?: {
      search?: string;
      active?: string;
      level?: string;
    },
    viewerRole?: UserRole,
  ): Promise<Array<Record<string, unknown>>> {
    const query: Record<string, unknown> = {};

    if (filters?.active === 'true') {
      query.active = true;
    } else if (filters?.active === 'false') {
      query.active = false;
    }

    if (filters?.level) {
      query.level = filters.level;
    }

    if (filters?.search?.trim()) {
      const regex = new RegExp(this.escapeRegex(filters.search.trim()), 'i');
      query.$or = [
        { name: regex },
        { phone: regex },
        { email: regex },
        { notes: regex },
      ];
    }

    const students = await this.studentModel
      .find(query)
      .sort({ active: -1, name: 1 })
      .exec();

    // The login account e-mail is the source of truth shown in the student
    // profile; the student document may hold a stale e-mail.
    const users = await this.userModel
      .find({ student: { $in: students.map((s) => s._id) } })
      .select('email student')
      .lean()
      .exec();
    const emailByStudent = new Map<string, string>();
    for (const u of users) {
      if (u.student && u.email)
        emailByStudent.set(u.student.toString(), u.email);
    }

    return students.map((s) => {
      const plain = s.toObject() as unknown as Record<string, unknown>;
      const accountEmail = emailByStudent.get(s._id.toString());
      const maskedParq = this.maskParqForRole(
        plain.parq as StudentParq | null | undefined,
        viewerRole,
      );
      const maskedParqHistory = this.maskParqHistoryForRole(
        plain.parqHistory as StudentParq[] | null | undefined,
        viewerRole,
      );
      return {
        ...plain,
        ...(accountEmail ? { email: accountEmail } : {}),
        parq: maskedParq,
        parqHistory: maskedParqHistory,
      };
    });
  }

  async findOne(id: string): Promise<StudentDocument> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do aluno inválido.');
    }
    const student = await this.studentModel.findById(id).exec();
    if (!student) {
      throw new NotFoundException('Aluno não encontrado.');
    }
    return student;
  }

  async findOneForViewer(
    id: string,
    viewerRole: UserRole,
  ): Promise<Record<string, unknown>> {
    const student = await this.findOne(id);
    const plain = student.toObject() as unknown as Record<string, unknown>;
    return {
      ...plain,
      parq: this.maskParqForRole(
        plain.parq as StudentParq | null | undefined,
        viewerRole,
      ),
      parqHistory: this.maskParqHistoryForRole(
        plain.parqHistory as StudentParq[] | null | undefined,
        viewerRole,
      ),
    };
  }

  async getMyParq(studentId: string | null): Promise<StudentParqOwnResponse> {
    if (!studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    const student = await this.findOne(studentId);
    const parq = this.normalizeParqEntry(student.parq);
    const parqHistory = this.normalizeParqHistory(student.parqHistory);
    const currentYear = getBrasiliaYear();
    const needsAnnualRenewal =
      !parq || resolveParqReferenceYear(parq) < currentYear;
    return {
      studentId: student._id.toString(),
      fullName: student.name,
      phone: student.phone ?? '',
      parq,
      parqHistory,
      currentYear,
      needsAnnualRenewal,
    };
  }

  async submitMyParq(
    studentId: string | null,
    dto: SubmitParqDto,
  ): Promise<StudentParq> {
    if (!studentId) {
      throw new BadRequestException('Perfil de aluno não vinculado à conta.');
    }
    this.assertValidBirthDate(dto.birthDate);
    const student = await this.findOne(studentId);

    const submittedAt = new Date();
    const parqData: StudentParq = {
      referenceYear: getBrasiliaYear(submittedAt),
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      cpf: this.formatCpf(dto.cpf),
      birthDate: dto.birthDate,
      isMinor: dto.isMinor,
      emergencyContactName: dto.emergencyContactName.trim(),
      emergencyContactPhone: dto.emergencyContactPhone.trim(),
      heartOrBloodPressureIssue: dto.heartOrBloodPressureIssue,
      chestPainDuringActivity: dto.chestPainDuringActivity,
      chestPainLastMonth: dto.chestPainLastMonth,
      boneOrJointIssue: dto.boneOrJointIssue,
      dizzinessOrLossOfConsciousness: dto.dizzinessOrLossOfConsciousness,
      continuousMedication: dto.continuousMedication,
      continuousMedicalTreatment: dto.continuousMedicalTreatment,
      heartOrPressureTreatment: dto.heartOrPressureTreatment,
      surgeryAffectingActivity: dto.surgeryAffectingActivity,
      otherMedicalReason: dto.otherMedicalReason,
      declarationAccepted: dto.declarationAccepted,
      hasMedicalRisk: computeParqHasMedicalRisk(dto),
      submittedAt,
    };

    const previousParq = this.normalizeParqEntry(student.parq);
    const existingHistory = this.normalizeParqHistory(student.parqHistory);
    student.parqHistory = previousParq
      ? [previousParq, ...existingHistory]
      : existingHistory;
    student.parq = parqData;
    await student.save();
    return parqData;
  }

  async getStudentParq(
    id: string,
    viewerRole: UserRole,
  ): Promise<StudentParqViewerResponse> {
    const student = await this.findOne(id);
    const rawParq = this.normalizeParqEntry(student.parq);
    const rawHistory = this.normalizeParqHistory(student.parqHistory);
    const currentYear = getBrasiliaYear();
    const needsAnnualRenewal =
      !rawParq || resolveParqReferenceYear(rawParq) < currentYear;
    return {
      studentId: student._id.toString(),
      studentName: student.name,
      phone: student.phone ?? '',
      parq: this.maskParqForRole(rawParq, viewerRole),
      parqHistory: this.maskParqHistoryForRole(rawHistory, viewerRole),
      currentYear,
      needsAnnualRenewal,
      cpfHidden: Boolean(
        (rawParq || rawHistory.length > 0) && viewerRole !== UserRole.ADMIN,
      ),
    };
  }

  async update(id: string, dto: UpdateStudentDto): Promise<StudentDocument> {
    const student = await this.findOne(id);

    const nextName = dto.name !== undefined ? dto.name.trim() : student.name;
    const nextPhone =
      dto.phone !== undefined ? dto.phone.trim() : student.phone;

    if (
      nextName.toLowerCase() !== student.name.toLowerCase() ||
      nextPhone !== student.phone
    ) {
      const duplicate = await this.studentModel
        .findOne({
          _id: { $ne: student._id },
          name: new RegExp(`^${this.escapeRegex(nextName)}$`, 'i'),
          phone: nextPhone,
        })
        .exec();

      if (duplicate) {
        throw new ConflictException(
          `Já existe um aluno "${nextName}" cadastrado com este telefone.`,
        );
      }
    }

    student.name = nextName;
    student.phone = nextPhone;
    if (dto.email !== undefined) student.email = dto.email.trim();
    if (dto.level !== undefined) student.level = dto.level;
    if (dto.gender !== undefined) student.gender = dto.gender;
    if (dto.notes !== undefined) student.notes = dto.notes.trim();
    if (dto.active !== undefined) student.active = dto.active;

    return student.save();
  }

  async remove(id: string): Promise<{ deleted: boolean; id: string }> {
    const student = await this.findOne(id);
    const normalizedEmail = student.email?.trim().toLowerCase() ?? '';
    const studentIdStr = student._id.toString();
    const studentUserOrFilters: Record<string, unknown>[] = [
      { student: student._id },
    ];
    if (normalizedEmail) {
      studentUserOrFilters.push({ email: normalizedEmail });
    }

    await Promise.all([
      this.bookingModel
        .updateMany(
          {
            $or: [
              { students: student._id },
              { externalCheckinStudents: student._id },
              { preEnrolledStudents: student._id },
              { 'waitlist.student': student._id },
            ],
          },
          {
            $pull: {
              students: student._id,
              externalCheckinStudents: student._id,
              preEnrolledStudents: student._id,
              waitlist: { student: student._id },
            },
          },
        )
        .exec(),
      this.rentalModel
        .updateMany(
          {
            reservedByStudent: student._id,
            status: RentalStatus.RESERVED,
          },
          {
            $set: {
              status: RentalStatus.AVAILABLE,
              reservedByStudent: null,
              reservedAt: null,
            },
          },
        )
        .exec(),
      this.rentalModel
        .updateMany(
          {
            reservedByStudent: student._id,
            status: { $ne: RentalStatus.RESERVED },
          },
          {
            $set: {
              reservedByStudent: null,
              reservedAt: null,
            },
          },
        )
        .exec(),
      this.tournamentCategoryModel
        .updateMany(
          {
            'entries.players': {
              $elemMatch: {
                source: TournamentPlayerSource.STUDENT,
                refId: studentIdStr,
              },
            },
          },
          {
            $pull: {
              entries: {
                players: {
                  $elemMatch: {
                    source: TournamentPlayerSource.STUDENT,
                    refId: studentIdStr,
                  },
                },
              },
            },
          },
        )
        .exec(),
      this.userModel
        .deleteMany({
          role: UserRole.STUDENT,
          $or: studentUserOrFilters,
        })
        .exec(),
      this.userModel
        .updateMany(
          { student: student._id, role: { $ne: UserRole.STUDENT } },
          { $set: { student: null } },
        )
        .exec(),
      this.studentModel.deleteOne({ _id: student._id }).exec(),
    ]);
    return { deleted: true, id };
  }

  async findRegistrationLogs(
    filters?: QueryRegistrationLogDto,
  ): Promise<StudentRegistrationLogView[]> {
    const [auditLogs, students, studentUsers] = await Promise.all([
      this.registrationLogModel.find().sort({ registeredAt: -1 }).lean().exec(),
      this.studentModel.find().lean().exec(),
      this.userModel
        .find({ role: UserRole.STUDENT })
        .select('student email googleId createdAt')
        .lean()
        .exec(),
    ]);

    const currentStudentIds = new Set(students.map((s) => s._id.toString()));
    const loggedStudentIds = new Set(
      auditLogs
        .map((log) => (log.studentId ? log.studentId.toString() : null))
        .filter((id): id is string => Boolean(id)),
    );

    const userByStudentId = new Map<
      string,
      (typeof studentUsers)[number] & { createdAt?: Date }
    >();
    const userByEmail = new Map<
      string,
      (typeof studentUsers)[number] & { createdAt?: Date }
    >();

    for (const user of studentUsers) {
      const typedUser = user as (typeof studentUsers)[number] & {
        createdAt?: Date;
      };
      if (typedUser.student) {
        userByStudentId.set(typedUser.student.toString(), typedUser);
      }
      const normEmail = typedUser.email?.trim().toLowerCase() ?? '';
      if (normEmail) {
        userByEmail.set(normEmail, typedUser);
      }
    }

    const items: StudentRegistrationLogView[] = auditLogs.map((log) => {
      const studentIdStr = log.studentId ? log.studentId.toString() : null;
      return {
        id: log._id.toString(),
        studentId: studentIdStr,
        studentName: log.studentName,
        email: log.email ?? '',
        phone: log.phone ?? '',
        level: log.level,
        gender: log.gender ?? null,
        source: log.source,
        registeredAt: new Date(log.registeredAt).toISOString(),
        studentExists: Boolean(
          studentIdStr && currentStudentIds.has(studentIdStr),
        ),
        isLegacy: false,
      };
    });

    for (const student of students) {
      const studentIdStr = student._id.toString();
      if (loggedStudentIds.has(studentIdStr)) continue;

      const normEmail = student.email?.trim().toLowerCase() ?? '';
      const linkedUser =
        userByStudentId.get(studentIdStr) ??
        (normEmail ? userByEmail.get(normEmail) : undefined);

      let source: StudentRegistrationSource;
      if (linkedUser?.googleId) {
        source = StudentRegistrationSource.SITE_GOOGLE;
      } else if (linkedUser) {
        source = StudentRegistrationSource.SITE_EMAIL;
      } else {
        source = StudentRegistrationSource.ADMIN;
      }

      const studentCreatedAt = (student as { createdAt?: Date }).createdAt;
      const registeredDate =
        linkedUser?.createdAt ?? studentCreatedAt ?? new Date(0);

      items.push({
        id: `legacy-${studentIdStr}`,
        studentId: studentIdStr,
        studentName: student.name,
        email: (student.email || linkedUser?.email || '').trim().toLowerCase(),
        phone: student.phone ?? '',
        level: student.level,
        gender: student.gender ?? null,
        source,
        registeredAt: new Date(registeredDate).toISOString(),
        studentExists: true,
        isLegacy: true,
      });
    }

    const sourceFilter = filters?.source;
    const search = filters?.search?.trim().toLowerCase() ?? '';

    return items
      .filter((item) => {
        if (sourceFilter && item.source !== sourceFilter) return false;
        if (!search) return true;
        return (
          item.studentName.toLowerCase().includes(search) ||
          item.email.toLowerCase().includes(search) ||
          item.phone.toLowerCase().includes(search) ||
          item.level.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
  }

  private normalizeParqEntry(
    parq: StudentParq | null | undefined,
  ): StudentParq | null {
    if (!parq) return null;
    const maybeSubdoc = parq as unknown as { toObject?: () => StudentParq };
    const plain =
      typeof maybeSubdoc.toObject === 'function'
        ? maybeSubdoc.toObject()
        : Object.assign({}, parq);
    const record = plain as StudentParq & { imageUseAuthorized?: unknown };
    const { imageUseAuthorized: _legacyImageAuth, ...clean } = record;
    return {
      ...clean,
      referenceYear: resolveParqReferenceYear(clean),
    };
  }

  private normalizeParqHistory(
    history: StudentParq[] | null | undefined,
  ): StudentParq[] {
    if (!Array.isArray(history) || history.length === 0) return [];
    return history
      .map((entry) => this.normalizeParqEntry(entry))
      .filter((entry): entry is StudentParq => entry !== null)
      .sort((a, b) => {
        const timeA = new Date(a.submittedAt).getTime();
        const timeB = new Date(b.submittedAt).getTime();
        return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
      });
  }

  private maskParqForRole(
    parq: StudentParq | null | undefined,
    viewerRole?: UserRole,
  ): (Omit<StudentParq, 'cpf'> & { cpf?: string }) | null {
    const plain = this.normalizeParqEntry(parq);
    if (!plain) return null;
    if (viewerRole === UserRole.ADMIN) {
      return plain;
    }
    const { cpf: _cpf, ...rest } = plain;
    return rest;
  }

  private maskParqHistoryForRole(
    history: StudentParq[] | null | undefined,
    viewerRole?: UserRole,
  ): Array<Omit<StudentParq, 'cpf'> & { cpf?: string }> {
    return this.normalizeParqHistory(history).map((entry) => {
      if (viewerRole === UserRole.ADMIN) {
        return entry;
      }
      const { cpf: _cpf, ...rest } = entry;
      return rest;
    });
  }

  private formatCpf(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 11) {
      throw new BadRequestException('Informe um CPF válido (11 dígitos).');
    }
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }

  private assertValidBirthDate(value: string): void {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      throw new BadRequestException('Data de nascimento inválida.');
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    const matchesCalendar =
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
    if (!matchesCalendar || date.getTime() > Date.now() || year < 1900) {
      throw new BadRequestException('Data de nascimento inválida.');
    }
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
