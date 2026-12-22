import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { Student, StudentDocument } from './schemas/student.schema.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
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

@Injectable()
export class StudentsService {
  constructor(
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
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
    return created.save();
  }

  async findAll(filters?: {
    search?: string;
    active?: string;
    level?: string;
  }): Promise<Array<Record<string, unknown>>> {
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
      return accountEmail ? { ...plain, email: accountEmail } : plain;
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

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
