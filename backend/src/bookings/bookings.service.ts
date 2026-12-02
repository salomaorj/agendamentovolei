import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  Booking,
  BookingDocument,
  BookingStatus,
  ClassLevel,
  MAX_STUDENTS_PER_CLASS,
  type WaitlistEntry,
  type WithdrawalRecord,
} from './schemas/booking.schema.js';
import {
  Court,
  CourtDocument,
  CourtStatus,
} from '../courts/schemas/court.schema.js';
import {
  Student,
  StudentDocument,
} from '../students/schemas/student.schema.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { MailService } from '../mail/mail.service.js';

export type BookingVisibility = 'public' | 'student' | 'coach' | 'admin';

const STUDENT_PUBLIC_FIELDS = '_id name level active';

@Injectable()
export class BookingsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(Court.name)
    private readonly courtModel: Model<CourtDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    private readonly mailService: MailService,
  ) {}

  async create(dto: CreateBookingDto) {
    const court = await this.courtModel.findById(dto.courtId).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }

    const uniqueStudentIds = Array.from(new Set(dto.studentIds ?? []));
    const studentObjectIds = await this.validateAndResolveStudents(
      uniqueStudentIds,
    );

    const endTime = dto.endTime ?? this.addOneHour(dto.startTime);
    const status = dto.status ?? BookingStatus.CONFIRMED;
    const cancellationReason =
      status === BookingStatus.CANCELLED
        ? (dto.cancellationReason?.trim() ?? '')
        : '';

    if (status !== BookingStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, dto.startTime, endTime);
      await this.ensureNoConflicts({
        courtId: court._id,
        studentIds: studentObjectIds,
        date: dto.date,
        startTime: dto.startTime,
        endTime,
      });
    }

    const created = new this.bookingModel({
      court: court._id,
      students: studentObjectIds,
      waitlist: [],
      withdrawalHistory: [],
      maxStudents: MAX_STUDENTS_PER_CLASS,
      classLevel: dto.classLevel ?? ClassLevel.INICIANTE,
      date: dto.date,
      startTime: dto.startTime,
      endTime,
      coachName: dto.coachName?.trim() ?? '',
      status,
      cancellationReason,
      notes: dto.notes?.trim() ?? '',
    });

    const saved = await created.save();
    return this.findOne(saved._id.toString(), 'admin');
  }

  async findAll(
    queryDto: QueryBookingDto,
    visibility: BookingVisibility = 'admin',
  ) {
    const filter: Record<string, unknown> = {};

    if (queryDto.date) {
      filter.date = queryDto.date;
    } else if (queryDto.startDate || queryDto.endDate) {
      const dateFilter: Record<string, string> = {};
      if (queryDto.startDate) dateFilter.$gte = queryDto.startDate;
      if (queryDto.endDate) dateFilter.$lte = queryDto.endDate;
      filter.date = dateFilter;
    }

    if (queryDto.courtId) {
      filter.court = new Types.ObjectId(queryDto.courtId);
    }
    if (queryDto.studentId) {
      filter.students = new Types.ObjectId(queryDto.studentId);
    }
    if (queryDto.classLevel) {
      filter.classLevel = queryDto.classLevel;
    }
    if (queryDto.status) {
      filter.status = queryDto.status;
    }

    const docs = await this.bookingModel
      .find(filter)
      .populate('court')
      .populate(this.getStudentPopulateOption(visibility))
      .populate(this.getWaitlistPopulateOption(visibility))
      .sort({ date: -1, startTime: 1 })
      .exec();

    return docs.map((doc) => this.serializeBookingForVisibility(doc, visibility));
  }

  async findStudentClasses(studentId: string) {
    if (!isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluno inválido.');
    }
    const studentObjId = new Types.ObjectId(studentId);
    const docs = await this.bookingModel
      .find({
        $or: [{ students: studentObjId }, { 'waitlist.student': studentObjId }],
      })
      .populate('court')
      .populate(this.getStudentPopulateOption('student'))
      .populate(this.getWaitlistPopulateOption('student'))
      .sort({ date: -1, startTime: 1 })
      .exec();

    return docs.map((doc) => this.serializeBookingForVisibility(doc, 'student'));
  }

  async findOne(id: string, visibility: BookingVisibility = 'admin') {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID da aula inválido.');
    }
    const booking = await this.bookingModel
      .findById(id)
      .populate('court')
      .populate(this.getStudentPopulateOption(visibility))
      .populate(this.getWaitlistPopulateOption(visibility))
      .exec();

    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    return this.serializeBookingForVisibility(booking, visibility);
  }

  async update(id: string, dto: UpdateBookingDto) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID da aula inválido.');
    }
    const existing = await this.bookingModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Aula não encontrada.');
    }

    const previousStatus = existing.status;
    const previousStudentIds = (existing.students ?? []).map((s) =>
      s.toString(),
    );

    const courtId = dto.courtId ?? existing.court.toString();
    const date = dto.date ?? existing.date;
    const startTime = dto.startTime ?? existing.startTime;
    const endTime =
      dto.endTime ??
      (dto.startTime !== undefined
        ? this.addOneHour(startTime)
        : this.normalizeEndTime(startTime, existing.endTime));
    const status = dto.status ?? existing.status;

    const court = await this.courtModel.findById(courtId).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }

    const existingStudentIdSet = new Set(previousStudentIds);
    const studentObjectIds =
      dto.studentIds !== undefined
        ? await this.validateAndResolveStudents(
            Array.from(new Set(dto.studentIds)),
            existingStudentIdSet,
          )
        : (existing.students ?? []);

    if (status !== BookingStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, startTime, endTime);
      await this.ensureNoConflicts({
        courtId: court._id,
        studentIds: studentObjectIds,
        date,
        startTime,
        endTime,
        excludeBookingId: existing._id,
      });
    }

    // If admin manually enrolled someone who was on the waitlist, remove them from waitlist
    const enrolledIdSet = new Set(studentObjectIds.map((s) => s.toString()));
    const filteredWaitlist = (existing.waitlist ?? []).filter(
      (entry) => !enrolledIdSet.has(entry.student.toString()),
    );

    existing.court = court._id;
    existing.students = studentObjectIds;
    existing.waitlist = filteredWaitlist;
    existing.maxStudents = MAX_STUDENTS_PER_CLASS;
    if (dto.classLevel !== undefined) existing.classLevel = dto.classLevel;
    existing.date = date;
    existing.startTime = startTime;
    existing.endTime = endTime;
    existing.status = status;

    if (status === BookingStatus.CANCELLED) {
      if (dto.cancellationReason !== undefined) {
        existing.cancellationReason = dto.cancellationReason.trim();
      }
    } else {
      existing.cancellationReason = '';
    }

    if (dto.coachName !== undefined) existing.coachName = dto.coachName.trim();
    if (dto.notes !== undefined) existing.notes = dto.notes.trim();

    await existing.save();

    // Send email notifications, record withdrawals, and auto-promote from waitlist
    const becameCancelled =
      previousStatus !== BookingStatus.CANCELLED &&
      status === BookingStatus.CANCELLED;

    if (becameCancelled && previousStudentIds.length > 0) {
      const affectedStudents = await this.studentModel
        .find({ _id: { $in: previousStudentIds } })
        .exec();
      await this.mailService.notifyClassCancelled({
        students: affectedStudents.map((s) => ({
          name: s.name,
          email: s.email,
        })),
        courtName: court.name,
        date: existing.date,
        startTime: existing.startTime,
        endTime: existing.endTime,
        classLevel: existing.classLevel,
        reason: existing.cancellationReason,
      });
    } else if (
      dto.studentIds !== undefined &&
      status !== BookingStatus.CANCELLED &&
      previousStudentIds.length > 0
    ) {
      const removedIds = previousStudentIds.filter(
        (prevId) => !enrolledIdSet.has(prevId),
      );

      if (removedIds.length > 0) {
        const removedStudents = await this.studentModel
          .find({ _id: { $in: removedIds } })
          .exec();

        const promotedStudents = await this.promoteFromWaitlist(
          existing._id.toString(),
        );

        const withdrawalEntries: WithdrawalRecord[] = removedStudents.map(
          (student, index) => ({
            student: student._id,
            studentName: student.name,
            removedAt: new Date(),
            removedBy: 'admin',
            promotedStudentName: promotedStudents[index]?.name ?? '',
          }),
        );

        await this.bookingModel
          .updateOne(
            { _id: existing._id },
            {
              $push: {
                withdrawalHistory: { $each: withdrawalEntries },
              },
            },
          )
          .exec();

        await this.mailService.notifyStudentsRemoved({
          students: removedStudents.map((s) => ({
            name: s.name,
            email: s.email,
          })),
          courtName: court.name,
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
          classLevel: existing.classLevel,
        });
      }
    }

    return this.findOne(existing._id.toString(), 'admin');
  }

  async updateStatus(
    id: string,
    status: BookingStatus,
    cancellationReason?: string,
  ) {
    return this.update(id, {
      status,
      ...(cancellationReason !== undefined ? { cancellationReason } : {}),
    });
  }

  async cancelClass(id: string, reason?: string) {
    return this.update(id, {
      status: BookingStatus.CANCELLED,
      cancellationReason: reason?.trim() ?? '',
    });
  }

  async addStudentToBooking(
    bookingId: string,
    studentId: string,
    visibility: BookingVisibility = 'coach',
  ) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const [booking, student] = await Promise.all([
      this.bookingModel.findById(bookingId).exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (!student) {
      throw new NotFoundException('Aluno não encontrado.');
    }
    if (!student.active) {
      throw new BadRequestException(
        `O aluno "${student.name}" está inativo e não pode ser inserido na aula.`,
      );
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException(
        'Não é possível inserir alunos em uma aula cancelada.',
      );
    }
    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Não é possível inserir alunos em uma aula já concluída.',
      );
    }

    const alreadyEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === student._id.toString(),
    );
    if (alreadyEnrolled) {
      throw new ConflictException(
        `"${student.name}" já está inscrito nesta aula.`,
      );
    }

    const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    if ((booking.students?.length ?? 0) >= maxStudents) {
      throw new BadRequestException(
        `Esta aula já atingiu o limite máximo de ${maxStudents} alunos.`,
      );
    }

    await this.ensureNoStudentConflict({
      studentIds: [student._id],
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      excludeBookingId: booking._id,
    });

    const updated = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          status: { $nin: [BookingStatus.CANCELLED, BookingStatus.COMPLETED] },
          students: { $ne: student._id },
          $expr: {
            $lt: [
              { $size: { $ifNull: ['$students', []] } },
              { $ifNull: ['$maxStudents', MAX_STUDENTS_PER_CLASS] },
            ],
          },
        },
        {
          $addToSet: { students: student._id },
          $pull: { waitlist: { student: student._id } },
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      throw new BadRequestException(
        `Não foi possível inserir o aluno: a aula atingiu o limite máximo de ${maxStudents} alunos.`,
      );
    }

    return this.findOne(bookingId, visibility);
  }

  async removeStudentFromBooking(bookingId: string, studentId: string) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const existing = await this.bookingModel
      .findById(bookingId)
      .populate('court')
      .exec();
    if (!existing) {
      throw new NotFoundException('Aula não encontrada.');
    }

    const wasEnrolled = (existing.students ?? []).some(
      (id) => id.toString() === studentId,
    );

    await this.bookingModel
      .updateOne(
        { _id: existing._id },
        { $pull: { students: new Types.ObjectId(studentId) } },
      )
      .exec();

    if (wasEnrolled && existing.status !== BookingStatus.CANCELLED) {
      const removedStudent = await this.studentModel.findById(studentId).exec();
      const promoted = await this.promoteFromWaitlist(bookingId);
      const promotedStudentName = promoted[0]?.name ?? '';

      if (removedStudent) {
        await this.bookingModel
          .updateOne(
            { _id: existing._id },
            {
              $push: {
                withdrawalHistory: {
                  student: removedStudent._id,
                  studentName: removedStudent.name,
                  removedAt: new Date(),
                  removedBy: 'admin',
                  promotedStudentName,
                },
              },
            },
          )
          .exec();

        const court = existing.court as unknown as Court;
        await this.mailService.notifyStudentsRemoved({
          students: [
            { name: removedStudent.name, email: removedStudent.email },
          ],
          courtName: court?.name ?? 'Quadra',
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
          classLevel: existing.classLevel,
        });
      }
    }

    return this.findOne(bookingId, 'admin');
  }

  async checkIn(bookingId: string, studentId: string) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const [booking, student] = await Promise.all([
      this.bookingModel.findById(bookingId).populate('court').exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (!student || !student.active) {
      throw new BadRequestException(
        'Seu cadastro de aluno não está ativo para fazer check-in.',
      );
    }
    if (booking.status === BookingStatus.CANCELLED) {
      const reasonSuffix = booking.cancellationReason
        ? ` (${booking.cancellationReason})`
        : '';
      throw new BadRequestException(
        `Check-in indisponível: esta aula foi cancelada${reasonSuffix}.`,
      );
    }
    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Check-in encerrado: esta aula já foi concluída.',
      );
    }

    const studentObjectId = student._id;
    const alreadyEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === studentObjectId.toString(),
    );
    if (alreadyEnrolled) {
      throw new ConflictException('Você já reservou vaga nesta aula.');
    }

    const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    if ((booking.students?.length ?? 0) >= maxStudents) {
      throw new BadRequestException(
        `Check-in encerrado: esta aula atingiu o limite máximo de ${maxStudents} alunos. Você pode entrar na fila de espera.`,
      );
    }

    await this.ensureNoStudentConflict({
      studentIds: [studentObjectId],
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      excludeBookingId: booking._id,
    });

    // Atomic capacity guard against concurrent check-ins at the 16-student boundary
    const updated = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          status: { $nin: [BookingStatus.CANCELLED, BookingStatus.COMPLETED] },
          students: { $ne: studentObjectId },
          $expr: {
            $lt: [
              { $size: { $ifNull: ['$students', []] } },
              { $ifNull: ['$maxStudents', MAX_STUDENTS_PER_CLASS] },
            ],
          },
        },
        {
          $addToSet: { students: studentObjectId },
          $pull: { waitlist: { student: studentObjectId } },
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      throw new BadRequestException(
        `Check-in encerrado: todas as ${maxStudents} vagas desta aula foram preenchidas. Você pode entrar na fila de espera.`,
      );
    }

    return this.findOne(bookingId, 'student');
  }

  async checkOut(bookingId: string, studentId: string) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const [booking, student] = await Promise.all([
      this.bookingModel.findById(bookingId).exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Não é possível cancelar reserva em uma aula já concluída.',
      );
    }

    const studentObjectId = new Types.ObjectId(studentId);
    const wasEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === studentId,
    );

    await this.bookingModel
      .updateOne(
        { _id: booking._id },
        { $pull: { students: studentObjectId } },
      )
      .exec();

    if (wasEnrolled) {
      const promoted =
        booking.status !== BookingStatus.CANCELLED
          ? await this.promoteFromWaitlist(bookingId)
          : [];
      const promotedStudentName = promoted[0]?.name ?? '';

      await this.bookingModel
        .updateOne(
          { _id: booking._id },
          {
            $push: {
              withdrawalHistory: {
                student: studentObjectId,
                studentName: student?.name ?? 'Aluno',
                removedAt: new Date(),
                removedBy: 'self',
                promotedStudentName,
              },
            },
          },
        )
        .exec();
    }

    return this.findOne(bookingId, 'student');
  }

  async joinWaitlist(bookingId: string, studentId: string) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const [booking, student] = await Promise.all([
      this.bookingModel.findById(bookingId).exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (!student || !student.active) {
      throw new BadRequestException(
        'Seu cadastro de aluno não está ativo para entrar na fila de espera.',
      );
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException(
        'Não é possível entrar na fila de espera de uma aula cancelada.',
      );
    }
    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Não é possível entrar na fila de espera de uma aula já concluída.',
      );
    }

    const studentIdStr = student._id.toString();
    const alreadyEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === studentIdStr,
    );
    if (alreadyEnrolled) {
      throw new ConflictException('Você já está inscrito nesta aula.');
    }

    const alreadyWaitlisted = (booking.waitlist ?? []).some(
      (entry) => entry.student.toString() === studentIdStr,
    );
    if (alreadyWaitlisted) {
      throw new ConflictException(
        'Você já está na fila de espera desta aula.',
      );
    }

    const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    if ((booking.students?.length ?? 0) < maxStudents) {
      throw new BadRequestException(
        'Ainda há vagas disponíveis nesta aula. Faça o check-in diretamente!',
      );
    }

    await this.ensureNoStudentConflict({
      studentIds: [student._id],
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      excludeBookingId: booking._id,
    });

    const entry: WaitlistEntry = {
      student: student._id,
      joinedAt: new Date(),
    };

    await this.bookingModel
      .updateOne(
        {
          _id: booking._id,
          'waitlist.student': { $ne: student._id },
        },
        {
          $push: { waitlist: entry },
        },
      )
      .exec();

    return this.findOne(bookingId, 'student');
  }

  async leaveWaitlist(
    bookingId: string,
    studentId: string,
    visibility: BookingVisibility = 'student',
  ) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const booking = await this.bookingModel.findById(bookingId).exec();
    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }

    await this.bookingModel
      .updateOne(
        { _id: booking._id },
        { $pull: { waitlist: { student: new Types.ObjectId(studentId) } } },
      )
      .exec();

    return this.findOne(bookingId, visibility);
  }

  async remove(id: string): Promise<{ deleted: boolean; id: string }> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID da aula inválido.');
    }
    const existing = await this.bookingModel
      .findById(id)
      .populate('court')
      .populate('students')
      .exec();
    if (!existing) {
      throw new NotFoundException('Aula não encontrada.');
    }

    const enrolledStudents = (existing.students ?? []) as unknown as Student[];
    const court = existing.court as unknown as Court;

    await this.bookingModel.deleteOne({ _id: existing._id }).exec();

    if (
      existing.status !== BookingStatus.CANCELLED &&
      existing.status !== BookingStatus.COMPLETED &&
      enrolledStudents.length > 0
    ) {
      await this.mailService.notifyClassCancelled({
        students: enrolledStudents.map((s) => ({
          name: s.name,
          email: s.email,
        })),
        courtName: court?.name ?? 'Quadra',
        date: existing.date,
        startTime: existing.startTime,
        endTime: existing.endTime,
        classLevel: existing.classLevel,
        reason: 'Aula removida da grade pela administração.',
      });
    }

    return { deleted: true, id };
  }

  async getDailySchedule(
    date: string,
    visibility: BookingVisibility = 'public',
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('A data deve estar no formato YYYY-MM-DD.');
    }

    const bookingsQuery = this.bookingModel
      .find({ date })
      .populate('court')
      .sort({ startTime: 1, updatedAt: -1 });

    if (visibility !== 'public') {
      bookingsQuery
        .populate(this.getStudentPopulateOption(visibility))
        .populate(this.getWaitlistPopulateOption(visibility));
    }

    const [courts, allBookings] = await Promise.all([
      this.courtModel.find().sort({ number: 1 }).exec(),
      bookingsQuery.exec(),
    ]);

    const courtsWithSchedule = courts.map((court) => {
      const allCourtBookings = allBookings.filter((b) => {
        const courtRef = b.court as unknown as { _id: Types.ObjectId };
        return courtRef?._id?.toString() === court._id.toString();
      });

      const activeBookings = allCourtBookings.filter(
        (b) => b.status !== BookingStatus.CANCELLED,
      );
      const activeSlotKeys = new Set(activeBookings.map((b) => b.startTime));

      // Show cancelled classes on the grid only if no active class replaced that slot
      const visibleCancelled: BookingDocument[] = [];
      const seenCancelledSlots = new Set<string>();
      for (const b of allCourtBookings) {
        if (
          b.status === BookingStatus.CANCELLED &&
          !activeSlotKeys.has(b.startTime) &&
          !seenCancelledSlots.has(b.startTime)
        ) {
          seenCancelledSlots.add(b.startTime);
          visibleCancelled.push(b);
        }
      }

      const displayBookings = [...activeBookings, ...visibleCancelled]
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((booking) => this.serializeBookingForVisibility(booking, visibility));

      const totalMinutes =
        this.timeToMinutes(court.closeTime) -
        this.timeToMinutes(court.openTime);
      const bookedMinutes = activeBookings.reduce(
        (acc, b) =>
          acc +
          (this.timeToMinutes(b.endTime) - this.timeToMinutes(b.startTime)),
        0,
      );
      const enrolledStudentsCount = activeBookings.reduce(
        (acc, b) => acc + (b.students?.length ?? 0),
        0,
      );
      const occupancyRate =
        totalMinutes > 0
          ? Math.min(100, Math.round((bookedMinutes / totalMinutes) * 100))
          : 0;

      return {
        court,
        bookings: displayBookings,
        activeBookingsCount: activeBookings.length,
        bookedHours: Number((bookedMinutes / 60).toFixed(1)),
        totalHours: Number((totalMinutes / 60).toFixed(1)),
        occupancyRate,
        enrolledStudentsCount,
      };
    });

    const totalBookings = courtsWithSchedule.reduce(
      (acc, c) => acc + c.activeBookingsCount,
      0,
    );
    const totalEnrolledStudents = courtsWithSchedule.reduce(
      (acc, c) => acc + c.enrolledStudentsCount,
      0,
    );

    return {
      date,
      courts: courtsWithSchedule,
      totalBookings,
      totalEnrolledStudents,
      maxStudentsPerClass: MAX_STUDENTS_PER_CLASS,
    };
  }

  async getStats(date?: string, visibility: BookingVisibility = 'public') {
    const targetDate = date ?? this.getTodayDateString();
    const isStaff = visibility === 'admin' || visibility === 'coach';

    const [schedule, activeStudentsCount, totalStudentsCount, courts] =
      await Promise.all([
        this.getDailySchedule(targetDate, visibility),
        isStaff
          ? this.studentModel.countDocuments({ active: true }).exec()
          : Promise.resolve(0),
        isStaff
          ? this.studentModel.countDocuments().exec()
          : Promise.resolve(0),
        this.courtModel.find().sort({ number: 1 }).exec(),
      ]);

    const availableCourtsCount = courts.filter(
      (c) => c.status === CourtStatus.AVAILABLE,
    ).length;

    const upcomingQuery = this.bookingModel
      .find({
        date: { $gte: targetDate },
        status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
      })
      .populate('court')
      .sort({ date: 1, startTime: 1 })
      .limit(6);

    if (visibility !== 'public') {
      upcomingQuery
        .populate(this.getStudentPopulateOption(visibility))
        .populate(this.getWaitlistPopulateOption(visibility));
    }

    const upcomingRaw = await upcomingQuery.exec();
    const upcomingBookings = upcomingRaw.map((b) =>
      this.serializeBookingForVisibility(b, visibility),
    );

    return {
      date: targetDate,
      totalCourts: courts.length,
      availableCourtsCount,
      activeStudentsCount,
      totalStudentsCount,
      todayBookingsCount: schedule.totalBookings,
      todayEnrolledStudentsCount: schedule.totalEnrolledStudents,
      maxStudentsPerClass: MAX_STUDENTS_PER_CLASS,
      courtsOccupancy: schedule.courts.map((c) => ({
        courtId: c.court._id,
        courtNumber: c.court.number,
        courtName: c.court.name,
        status: c.court.status,
        bookedHours: c.bookedHours,
        totalHours: c.totalHours,
        occupancyRate: c.occupancyRate,
        bookingsCount: c.activeBookingsCount,
        enrolledStudentsCount: c.enrolledStudentsCount,
      })),
      upcomingBookings,
    };
  }

  private async promoteFromWaitlist(
    bookingId: string,
  ): Promise<StudentDocument[]> {
    const booking = await this.bookingModel
      .findById(bookingId)
      .populate('court')
      .exec();

    if (
      !booking ||
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.COMPLETED
    ) {
      return [];
    }

    const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    const currentCount = booking.students?.length ?? 0;
    const currentWaitlist = [...(booking.waitlist ?? [])].sort(
      (a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime(),
    );

    if (currentCount >= maxStudents || currentWaitlist.length === 0) {
      return [];
    }

    const promoted: StudentDocument[] = [];
    const enrolledIds = new Set(
      (booking.students ?? []).map((id) => id.toString()),
    );
    const remainingWaitlist: WaitlistEntry[] = [];

    for (const entry of currentWaitlist) {
      const candidateIdStr = entry.student.toString();

      if (enrolledIds.has(candidateIdStr)) {
        continue;
      }

      if (enrolledIds.size >= maxStudents) {
        remainingWaitlist.push(entry);
        continue;
      }

      const candidate = await this.studentModel.findById(entry.student).exec();
      if (!candidate || !candidate.active) {
        continue;
      }

      const hasConflict = await this.hasStudentConflict({
        studentId: candidate._id,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        excludeBookingId: booking._id,
      });

      if (hasConflict) {
        // Keep candidate on waitlist in case their other class changes, skip to next eligible person
        remainingWaitlist.push(entry);
        continue;
      }

      enrolledIds.add(candidateIdStr);
      booking.students.push(candidate._id);
      promoted.push(candidate);
    }

    if (
      promoted.length > 0 ||
      remainingWaitlist.length !== currentWaitlist.length
    ) {
      booking.waitlist = remainingWaitlist;
      await booking.save();
    }

    const court = booking.court as unknown as Court;
    for (const student of promoted) {
      await this.mailService.notifyPromotedFromWaitlist({
        student: { name: student.name, email: student.email },
        courtName: court?.name ?? 'Quadra',
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        classLevel: booking.classLevel,
      });
    }

    return promoted;
  }

  private serializeBookingForVisibility(
    booking: BookingDocument,
    visibility: BookingVisibility,
  ) {
    const obj = (
      typeof booking.toObject === 'function' ? booking.toObject() : booking
    ) as unknown as Record<string, unknown>;

    const rawStudents = Array.isArray(obj.students) ? obj.students : [];
    const rawWaitlist = Array.isArray(obj.waitlist)
      ? ([...obj.waitlist] as Array<{ joinedAt?: string | Date }>).sort(
          (a, b) =>
            new Date(a.joinedAt ?? 0).getTime() -
            new Date(b.joinedAt ?? 0).getTime(),
        )
      : [];
    const rawHistory = Array.isArray(obj.withdrawalHistory)
      ? ([...obj.withdrawalHistory] as Array<{ removedAt?: string | Date }>).sort(
          (a, b) =>
            new Date(b.removedAt ?? 0).getTime() -
            new Date(a.removedAt ?? 0).getTime(),
        )
      : [];

    const enrolledCount = rawStudents.length;
    const waitlistCount = rawWaitlist.length;
    const isStaff = visibility === 'admin' || visibility === 'coach';

    const base: Record<string, unknown> = {
      ...obj,
      enrolledCount,
      waitlistCount,
    };

    // Withdrawal history is strictly visible ONLY to Admin and Coaches (Professors)
    if (isStaff) {
      base.withdrawalHistory = rawHistory;
    } else {
      delete base.withdrawalHistory;
    }

    if (visibility === 'public') {
      base.students = [];
      base.waitlist = [];
      return base;
    }

    base.waitlist = rawWaitlist;
    return base;
  }

  private async validateAndResolveStudents(
    studentIds: string[],
    allowedInactiveIds: Set<string> = new Set(),
  ): Promise<Types.ObjectId[]> {
    if (studentIds.length > MAX_STUDENTS_PER_CLASS) {
      throw new BadRequestException(
        `Cada aula permite no máximo ${MAX_STUDENTS_PER_CLASS} alunos.`,
      );
    }
    if (studentIds.length === 0) {
      return [];
    }

    const students = await this.studentModel
      .find({ _id: { $in: studentIds } })
      .exec();

    if (students.length !== studentIds.length) {
      throw new NotFoundException(
        'Um ou mais alunos selecionados não foram encontrados.',
      );
    }

    const inactiveAdded = students.filter(
      (s) => !s.active && !allowedInactiveIds.has(s._id.toString()),
    );
    if (inactiveAdded.length > 0) {
      const names = inactiveAdded.map((s) => s.name).join(', ');
      throw new BadRequestException(
        `Não é possível matricular aluno(s) inativo(s): ${names}.`,
      );
    }

    const studentMap = new Map(students.map((s) => [s._id.toString(), s._id]));
    return studentIds.map((id) => studentMap.get(id)!);
  }

  private validateCourtAvailabilityAndTime(
    court: CourtDocument,
    startTime: string,
    endTime: string,
  ): void {
    if (court.status === CourtStatus.MAINTENANCE) {
      throw new BadRequestException(
        `A ${court.name} está em manutenção e indisponível para aulas.`,
      );
    }

    const startMinutes = this.timeToMinutes(startTime);
    const endMinutes = this.timeToMinutes(endTime);
    const openMinutes = this.timeToMinutes(court.openTime);
    const closeMinutes = this.timeToMinutes(court.closeTime);

    if (startMinutes % 60 !== 0 || endMinutes % 60 !== 0) {
      throw new BadRequestException(
        'As aulas são realizadas de hora em hora (horários cheios, ex: 08:00 às 09:00).',
      );
    }

    if (endMinutes - startMinutes !== 60) {
      throw new BadRequestException(
        'Cada aula deve ter duração fixa de 1 hora (de hora em hora).',
      );
    }

    if (startMinutes < openMinutes || endMinutes > closeMinutes) {
      throw new BadRequestException(
        `A ${court.name} funciona das ${court.openTime} às ${court.closeTime}.`,
      );
    }
  }

  private async ensureNoConflicts(params: {
    courtId: Types.ObjectId;
    studentIds: Types.ObjectId[];
    date: string;
    startTime: string;
    endTime: string;
    excludeBookingId?: Types.ObjectId;
  }): Promise<void> {
    const baseFilter: Record<string, unknown> = {
      date: params.date,
      status: { $ne: BookingStatus.CANCELLED },
      startTime: { $lt: params.endTime },
      endTime: { $gt: params.startTime },
    };

    if (params.excludeBookingId) {
      baseFilter._id = { $ne: params.excludeBookingId };
    }

    const courtConflict = await this.bookingModel
      .findOne({ ...baseFilter, court: params.courtId })
      .populate('court')
      .exec();

    if (courtConflict) {
      const conflictCourt = courtConflict.court as unknown as Court;
      throw new ConflictException(
        `Já existe uma aula agendada na ${conflictCourt?.name ?? 'quadra'} das ${courtConflict.startTime} às ${courtConflict.endTime}.`,
      );
    }

    if (params.studentIds.length > 0) {
      await this.ensureNoStudentConflict(params);
    }
  }

  private async hasStudentConflict(params: {
    studentId: Types.ObjectId;
    date: string;
    startTime: string;
    endTime: string;
    excludeBookingId?: Types.ObjectId;
  }): Promise<boolean> {
    const filter: Record<string, unknown> = {
      date: params.date,
      status: { $ne: BookingStatus.CANCELLED },
      startTime: { $lt: params.endTime },
      endTime: { $gt: params.startTime },
      students: params.studentId,
    };
    if (params.excludeBookingId) {
      filter._id = { $ne: params.excludeBookingId };
    }
    const existing = await this.bookingModel.findOne(filter).exec();
    return Boolean(existing);
  }

  private async ensureNoStudentConflict(params: {
    studentIds: Types.ObjectId[];
    date: string;
    startTime: string;
    endTime: string;
    excludeBookingId?: Types.ObjectId;
  }): Promise<void> {
    const filter: Record<string, unknown> = {
      date: params.date,
      status: { $ne: BookingStatus.CANCELLED },
      startTime: { $lt: params.endTime },
      endTime: { $gt: params.startTime },
      students: { $in: params.studentIds },
    };

    if (params.excludeBookingId) {
      filter._id = { $ne: params.excludeBookingId };
    }

    const studentConflicts = await this.bookingModel
      .find(filter)
      .populate('court')
      .populate('students')
      .exec();

    if (studentConflicts.length === 0) {
      return;
    }

    const requestedSet = new Set(params.studentIds.map((id) => id.toString()));
    const conflictDetails: string[] = [];

    for (const conflict of studentConflicts) {
      const conflictCourt = conflict.court as unknown as Court;
      const conflictStudents = (conflict.students ?? []) as unknown as Student[];
      const overlappingNames = conflictStudents
        .filter((s) =>
          requestedSet.has(
            (s as unknown as { _id: Types.ObjectId })._id?.toString(),
          ),
        )
        .map((s) => s.name);

      if (overlappingNames.length > 0) {
        conflictDetails.push(
          `${overlappingNames.join(', ')} (${conflictCourt?.name ?? 'outra quadra'}, ${conflict.startTime}–${conflict.endTime})`,
        );
      }
    }

    if (conflictDetails.length > 0) {
      throw new ConflictException(
        `Conflito de horário para aluno(s) já inscrito(s) neste horário: ${conflictDetails.join('; ')}.`,
      );
    }
  }

  private addOneHour(time: string): string {
    const minutes = this.timeToMinutes(time) + 60;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private normalizeEndTime(startTime: string, currentEndTime: string): string {
    const diff =
      this.timeToMinutes(currentEndTime) - this.timeToMinutes(startTime);
    return diff === 60 ? currentEndTime : this.addOneHour(startTime);
  }

  private timeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  private getStudentPopulateOption(visibility: BookingVisibility) {
    return visibility === 'admin' || visibility === 'coach'
      ? { path: 'students' }
      : { path: 'students', select: STUDENT_PUBLIC_FIELDS };
  }

  private getWaitlistPopulateOption(visibility: BookingVisibility) {
    return visibility === 'admin' || visibility === 'coach'
      ? { path: 'waitlist.student' }
      : { path: 'waitlist.student', select: STUDENT_PUBLIC_FIELDS };
  }

  private getTodayDateString(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
