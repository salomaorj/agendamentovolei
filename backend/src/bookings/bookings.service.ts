import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  Booking,
  BookingDocument,
  BookingStatus,
  ClassLevel,
  ClassType,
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
  resolveWhatsAppNotifications,
  Student,
  StudentDocument,
  StudentLevel,
  type StudentWhatsAppNotificationPreferences,
} from '../students/schemas/student.schema.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { MailService } from '../mail/mail.service.js';
import {
  type CheckinOpenedClassSummary,
  WhatsAppService,
} from '../whatsapp/whatsapp.service.js';

export type BookingVisibility = 'public' | 'student' | 'coach' | 'admin';

type NotifiableStudent = Pick<Student, 'name' | 'email' | 'phone'> & {
  _id?: Types.ObjectId | string;
  whatsappNotifications?: Partial<StudentWhatsAppNotificationPreferences> | null;
};

type CheckinOpenedCandidate = CheckinOpenedClassSummary & {
  bookingId?: string;
  maxStudents: number;
  notifyPreEnrolled?: boolean;
  enrolledStudentIds: Set<string>;
};

export interface QuickClassActionState {
  bookingId: string;
  studentName: string;
  studentActive: boolean;
  studentLevel: string;
  levelRestricted: boolean;
  court: {
    _id: string;
    name: string;
    number: number;
  };
  date: string;
  startTime: string;
  endTime: string;
  classLevel: string;
  classType: string;
  coachName: string;
  status: BookingStatus;
  cancellationReason: string;
  enrolledCount: number;
  maxStudents: number;
  waitlistCount: number;
  isCheckinOpen: boolean;
  checkinOpensAt: string | null;
  isEnrolled: boolean;
  waitlistPosition: number;
}

const BEGINNER_STUDENT_LEVELS = new Set<string>([
  StudentLevel.INICIANTE,
  StudentLevel.INICIANTE_PLUS,
]);
const RESTRICTED_CLASS_LEVELS_FOR_BEGINNERS = new Set<string>([
  ClassLevel.INTERMEDIARIO,
  ClassLevel.INTERMEDIARIO_PLUS,
  ClassLevel.AVANCADO,
]);

export function isBeginnerSelfEnrollBlocked(
  studentLevel?: string | null,
  classLevel?: string | null,
): boolean {
  if (!studentLevel || !classLevel) return false;
  return (
    BEGINNER_STUDENT_LEVELS.has(studentLevel) &&
    RESTRICTED_CLASS_LEVELS_FOR_BEGINNERS.has(classLevel)
  );
}

const STUDENT_PUBLIC_FIELDS = '_id name level active';
const CHECKIN_OPENED_LOOKBACK_MS = 30 * 60 * 1000;
const QUICK_ACTION_TOKEN_PURPOSE = 'whatsapp-class-action';
const MIN_QUICK_ACTION_TTL_SECONDS = 24 * 60 * 60;
const MAX_QUICK_ACTION_TTL_SECONDS = 7 * 24 * 60 * 60;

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
    private readonly whatsAppService: WhatsAppService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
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

    const repeatDays = Array.from(new Set(dto.repeatDaysOfWeek ?? [])).sort(
      (a, b) => a - b,
    );

    const checkinOpenDaysBefore =
      dto.checkinOpenDaysBefore !== undefined &&
      dto.checkinOpenDaysBefore !== null
        ? dto.checkinOpenDaysBefore
        : null;
    const checkinOpenTime =
      checkinOpenDaysBefore !== null
        ? (dto.checkinOpenTime?.trim() || '08:00')
        : '';

    // Non-recurring single class
    if (repeatDays.length === 0) {
      const checkinOpensAt = this.computeCheckinOpensAt(
        dto.date,
        dto.startTime,
        checkinOpenDaysBefore,
        checkinOpenTime,
      );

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

      const now = new Date();
      const isImmediateUpcomingCheckin =
        status !== BookingStatus.CANCELLED &&
        status !== BookingStatus.COMPLETED &&
        (!checkinOpensAt || checkinOpensAt.getTime() <= now.getTime()) &&
        this.isClassNotStartedYet(dto.date, dto.startTime, now);

      const created = new this.bookingModel({
        court: court._id,
        students: studentObjectIds,
        preEnrolledStudents: studentObjectIds,
        waitlist: [],
        withdrawalHistory: [],
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel: dto.classLevel ?? ClassLevel.INICIANTE,
        classType: dto.classType ?? ClassType.AULA,
        date: dto.date,
        startTime: dto.startTime,
        endTime,
        coachName: dto.coachName?.trim() ?? '',
        status,
        cancellationReason,
        notes: dto.notes?.trim() ?? '',
        recurrenceGroupId: '',
        recurrenceDaysOfWeek: [],
        recurrenceEndDate: '',
        checkinOpenDaysBefore,
        checkinOpenTime,
        checkinOpensAt,
        checkinNotificationSentAt: isImmediateUpcomingCheckin ? now : null,
      });

      const saved = await created.save();

      if (
        studentObjectIds.length > 0 &&
        status !== BookingStatus.CANCELLED &&
        status !== BookingStatus.COMPLETED
      ) {
        const addedStudents = await this.studentModel
          .find({ _id: { $in: studentObjectIds } })
          .exec();
        await this.notifyEnrollmentChanged(addedStudents ?? [], 'added', {
          bookingId: saved._id.toString(),
          courtName: court.name,
          date: saved.date,
          startTime: saved.startTime,
          endTime: saved.endTime,
          classLevel: saved.classLevel,
          coachName: saved.coachName,
        });
      }

      if (
        isImmediateUpcomingCheckin &&
        studentObjectIds.length < MAX_STUDENTS_PER_CLASS
      ) {
        await this.notifyCheckinOpenedForBookings([
          {
            bookingId: saved._id.toString(),
            maxStudents: saved.maxStudents || MAX_STUDENTS_PER_CLASS,
            notifyPreEnrolled: false,
            courtName: court.name,
            date: saved.date,
            startTime: saved.startTime,
            endTime: saved.endTime,
            classLevel: saved.classLevel,
            coachName: saved.coachName,
            enrolledStudentIds: new Set(
              studentObjectIds.map((studentObjId) => studentObjId.toString()),
            ),
          },
        ]);
      }

      return this.findOne(saved._id.toString(), 'admin');
    }

    // Recurring class across selected weekdays (all months of the year or until repeatEndDate)
    const recurrenceEndDate =
      dto.repeatEndDate?.trim() || this.addDaysISO(dto.date, 364);

    if (recurrenceEndDate < dto.date) {
      throw new BadRequestException(
        'A data de término da repetição deve ser igual ou posterior à data inicial.',
      );
    }

    const spanDays = this.diffDaysISO(dto.date, recurrenceEndDate);
    if (spanDays > 730) {
      throw new BadRequestException(
        'A repetição pode cobrir no máximo 2 anos (730 dias) por vez.',
      );
    }

    const candidateDates = this.generateRecurringDates(
      dto.date,
      recurrenceEndDate,
      repeatDays,
    );

    if (candidateDates.length === 0) {
      throw new BadRequestException(
        'Nenhuma data entre o início e o término corresponde aos dias da semana selecionados.',
      );
    }

    // Validate scheduler time rule once against the first candidate date
    this.computeCheckinOpensAt(
      candidateDates[0],
      dto.startTime,
      checkinOpenDaysBefore,
      checkinOpenTime,
    );

    if (status !== BookingStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, dto.startTime, endTime);
    }

    const conflictDateSet = new Set<string>();
    if (status !== BookingStatus.CANCELLED) {
      const existingCourtConflicts = await this.bookingModel
        .find({
          court: court._id,
          date: { $in: candidateDates },
          status: { $ne: BookingStatus.CANCELLED },
          startTime: { $lt: endTime },
          endTime: { $gt: dto.startTime },
        })
        .select('date')
        .exec();

      for (const conflict of existingCourtConflicts) {
        conflictDateSet.add(conflict.date);
      }

      if (studentObjectIds.length > 0) {
        const existingStudentConflicts = await this.bookingModel
          .find({
            students: { $in: studentObjectIds },
            date: { $in: candidateDates },
            status: { $ne: BookingStatus.CANCELLED },
            startTime: { $lt: endTime },
            endTime: { $gt: dto.startTime },
          })
          .select('date')
          .exec();

        for (const conflict of existingStudentConflicts) {
          conflictDateSet.add(conflict.date);
        }
      }
    }

    const datesToCreate: string[] = [];
    const skippedDates: string[] = [];
    for (const date of candidateDates) {
      if (conflictDateSet.has(date)) {
        skippedDates.push(date);
      } else {
        datesToCreate.push(date);
      }
    }

    if (datesToCreate.length === 0) {
      throw new ConflictException(
        `Todos os horários selecionados (${dto.startTime}–${endTime} na ${court.name}) já estão ocupados no período informado.`,
      );
    }

    const recurrenceGroupId = new Types.ObjectId().toString();
    const classLevel = dto.classLevel ?? ClassLevel.INICIANTE;
    const classType = dto.classType ?? ClassType.AULA;
    const coachName = dto.coachName?.trim() ?? '';
    const notes = dto.notes?.trim() ?? '';
    const now = new Date();

    const docsToInsert = datesToCreate.map((date) => {
      const occurrenceOpensAt = this.computeCheckinOpensAt(
        date,
        dto.startTime,
        checkinOpenDaysBefore,
        checkinOpenTime,
      );
      const isFutureScheduledRelease = Boolean(
        occurrenceOpensAt && occurrenceOpensAt.getTime() > now.getTime(),
      );
      return {
        court: court._id,
        students: studentObjectIds,
        preEnrolledStudents: studentObjectIds,
        waitlist: [],
        withdrawalHistory: [],
        maxStudents: MAX_STUDENTS_PER_CLASS,
        classLevel,
        classType,
        date,
        startTime: dto.startTime,
        endTime,
        coachName,
        status,
        cancellationReason,
        notes,
        recurrenceGroupId,
        recurrenceDaysOfWeek: repeatDays,
        recurrenceEndDate,
        checkinOpenDaysBefore,
        checkinOpenTime,
        checkinOpensAt: occurrenceOpensAt,
        checkinNotificationSentAt: isFutureScheduledRelease ? null : now,
      };
    });

    const inserted = await this.bookingModel.insertMany(docsToInsert);

    if (
      studentObjectIds.length > 0 &&
      status !== BookingStatus.CANCELLED &&
      status !== BookingStatus.COMPLETED
    ) {
      const addedStudents = await this.studentModel
        .find({ _id: { $in: studentObjectIds } })
        .exec();
      await this.notifyEnrollmentChanged(addedStudents ?? [], 'added', {
        bookingId: inserted[0]?._id?.toString(),
        courtName: court.name,
        date: datesToCreate[0],
        startTime: dto.startTime,
        endTime,
        classLevel,
        coachName,
      });
    }

    const firstSerialized = await this.findOne(
      inserted[0]._id.toString(),
      'admin',
    );

    return {
      ...firstSerialized,
      createdCount: datesToCreate.length,
      skippedCount: skippedDates.length,
      skippedDates,
      recurrenceGroupId,
      recurrenceEndDate,
    };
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
    if (queryDto.classType) {
      filter.classType = queryDto.classType;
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
    const previousCourtId = existing.court.toString();
    const previousStartTime = existing.startTime;
    const previousEndTime = existing.endTime;
    const previousCoachName = (existing.coachName ?? '').trim();
    const previousCheckinOpensAt = existing.checkinOpensAt
      ? new Date(existing.checkinOpensAt)
      : null;
    const wasCheckinLocked = Boolean(
      previousCheckinOpensAt &&
        !Number.isNaN(previousCheckinOpensAt.getTime()) &&
        previousCheckinOpensAt.getTime() > Date.now(),
    );
    const previousCheckinNotificationSentAt =
      existing.checkinNotificationSentAt ?? null;
    const previousStudentIds = (existing.students ?? []).map((s) =>
      s.toString(),
    );

    const courtId = dto.courtId ?? previousCourtId;
    const date = dto.date ?? existing.date;
    const startTime = dto.startTime ?? previousStartTime;
    const endTime =
      dto.endTime ??
      (dto.startTime !== undefined && dto.startTime !== previousStartTime
        ? this.addOneHour(startTime)
        : previousEndTime);
    const status = dto.status ?? existing.status;

    const court = await this.courtModel.findById(courtId).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }

    const isApplyingSeries = Boolean(
      dto.applyToFutureSeries && existing.recurrenceGroupId,
    );
    const normalizedRepeatDays =
      isApplyingSeries && dto.repeatDaysOfWeek !== undefined
        ? Array.from(new Set(dto.repeatDaysOfWeek)).sort((a, b) => a - b)
        : undefined;

    if (
      normalizedRepeatDays !== undefined &&
      normalizedRepeatDays.length === 0
    ) {
      throw new BadRequestException(
        'Selecione pelo menos um dia da semana para a recorrência.',
      );
    }

    const previousRepeatDays = Array.from(
      new Set(existing.recurrenceDaysOfWeek ?? []),
    ).sort((a, b) => a - b);
    const nextRepeatDays =
      normalizedRepeatDays !== undefined
        ? normalizedRepeatDays
        : previousRepeatDays;
    const weekdaysChanged =
      normalizedRepeatDays !== undefined &&
      normalizedRepeatDays.join(',') !== previousRepeatDays.join(',');

    const brasiliaNow = isApplyingSeries ? this.getBrasiliaNowParts() : null;
    const isExistingUpcoming = Boolean(
      brasiliaNow &&
        existing.status !== BookingStatus.COMPLETED &&
        (existing.date > brasiliaNow.dateISO ||
          (existing.date === brasiliaNow.dateISO &&
            existing.startTime > brasiliaNow.timeHHMM)),
    );
    const existingWeekday = this.parseUTCDate(date).getUTCDay();
    const willRemoveExistingForWeekdayChange = Boolean(
      weekdaysChanged &&
        isExistingUpcoming &&
        !nextRepeatDays.includes(existingWeekday),
    );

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
      if (!willRemoveExistingForWeekdayChange) {
        await this.ensureNoConflicts({
          courtId: court._id,
          studentIds: studentObjectIds,
          date,
          startTime,
          endTime,
          excludeBookingId: existing._id,
        });
      }
    }

    // If admin manually enrolled someone who was on the waitlist, remove them from waitlist
    const previousStudentIdSet = new Set(previousStudentIds);
    const existingWaitlistIdSet = new Set(
      (existing.waitlist ?? []).map((entry) => entry.student.toString()),
    );
    const rawRequestedIdSet = new Set(studentObjectIds.map((s) => s.toString()));
    const removedPreviousCount = previousStudentIds.filter(
      (prevId) => !rawRequestedIdSet.has(prevId),
    ).length;

    const remainingExistingWaitlist = (existing.waitlist ?? []).filter(
      (entry) => !rawRequestedIdSet.has(entry.student.toString()),
    );

    const effectiveMaxStudents = existing.maxStudents || MAX_STUDENTS_PER_CLASS;
    const reservedSpotsForWaitlist =
      dto.studentIds !== undefined &&
      status !== BookingStatus.CANCELLED &&
      status !== BookingStatus.COMPLETED &&
      removedPreviousCount > 0 &&
      remainingExistingWaitlist.length > 0
        ? Math.min(removedPreviousCount, remainingExistingWaitlist.length)
        : 0;
    const directEnrollLimit = Math.max(
      0,
      effectiveMaxStudents - reservedSpotsForWaitlist,
    );

    const effectiveStudentObjectIds: Types.ObjectId[] = [];
    const overflowWaitlistEntries: WaitlistEntry[] = [];

    if (reservedSpotsForWaitlist > 0 && studentObjectIds.length > directEnrollLimit) {
      // Keep previously enrolled + manually promoted waitlisted students first, then new additions up to directEnrollLimit
      for (const studentObjId of studentObjectIds) {
        const sid = studentObjId.toString();
        const isExistingOrWaitlisted =
          previousStudentIdSet.has(sid) || existingWaitlistIdSet.has(sid);
        if (
          isExistingOrWaitlisted ||
          effectiveStudentObjectIds.length < directEnrollLimit
        ) {
          effectiveStudentObjectIds.push(studentObjId);
        } else {
          overflowWaitlistEntries.push({
            student: studentObjId,
            joinedAt: new Date(),
          });
        }
      }
    } else {
      effectiveStudentObjectIds.push(...studentObjectIds);
    }

    const enrolledIdSet = new Set(
      effectiveStudentObjectIds.map((s) => s.toString()),
    );
    const manuallyPromotedWaitlistIds = (existing.waitlist ?? [])
      .map((entry) => entry.student.toString())
      .filter(
        (waitlistStudentId) =>
          enrolledIdSet.has(waitlistStudentId) &&
          !previousStudentIdSet.has(waitlistStudentId),
      );
    const filteredWaitlist = [
      ...remainingExistingWaitlist.filter(
        (entry) => !enrolledIdSet.has(entry.student.toString()),
      ),
      ...overflowWaitlistEntries,
    ];

    const nextCheckinDaysBefore =
      dto.checkinOpenDaysBefore !== undefined
        ? dto.checkinOpenDaysBefore
        : (existing.checkinOpenDaysBefore ?? null);
    const nextCheckinOpenTime =
      nextCheckinDaysBefore !== null
        ? (dto.checkinOpenTime !== undefined
            ? dto.checkinOpenTime.trim() || '08:00'
            : existing.checkinOpenTime || '08:00')
        : '';
    const nextCheckinOpensAt = this.computeCheckinOpensAt(
      date,
      startTime,
      nextCheckinDaysBefore,
      nextCheckinOpenTime,
    );

    const nextClassLevel = dto.classLevel ?? existing.classLevel;
    const nextClassType = dto.classType ?? existing.classType ?? ClassType.AULA;
    const nextCoachName =
      dto.coachName !== undefined
        ? dto.coachName.trim()
        : (existing.coachName ?? '');
    const nextNotes =
      dto.notes !== undefined ? dto.notes.trim() : (existing.notes ?? '');
    const nextCancellationReason =
      status === BookingStatus.CANCELLED
        ? dto.cancellationReason !== undefined
          ? dto.cancellationReason.trim()
          : (existing.cancellationReason ?? '')
        : '';

    const updateNow = new Date();
    const isNextCheckinInFuture = Boolean(
      nextCheckinOpensAt && nextCheckinOpensAt.getTime() > updateNow.getTime(),
    );
    const becameCheckinUnlocked =
      wasCheckinLocked &&
      !previousCheckinNotificationSentAt &&
      status !== BookingStatus.CANCELLED &&
      status !== BookingStatus.COMPLETED &&
      !isNextCheckinInFuture &&
      this.isClassNotStartedYet(date, startTime, updateNow);

    if (!willRemoveExistingForWeekdayChange) {
      existing.court = court._id;
      existing.students = effectiveStudentObjectIds;
      existing.externalCheckinStudents = (
        existing.externalCheckinStudents ?? []
      ).filter((id) => enrolledIdSet.has(id.toString()));
      if (dto.studentIds !== undefined) {
        existing.preEnrolledStudents = studentObjectIds;
      }
      existing.waitlist = filteredWaitlist;
      existing.maxStudents = MAX_STUDENTS_PER_CLASS;
      existing.classLevel = nextClassLevel;
      existing.classType = nextClassType;
      existing.date = date;
      existing.startTime = startTime;
      existing.endTime = endTime;
      existing.status = status;
      existing.cancellationReason = nextCancellationReason;
      existing.coachName = nextCoachName;
      existing.notes = nextNotes;
      existing.checkinOpenDaysBefore = nextCheckinDaysBefore;
      existing.checkinOpenTime = nextCheckinOpenTime;
      existing.checkinOpensAt = nextCheckinOpensAt;
      if (isNextCheckinInFuture) {
        existing.checkinNotificationSentAt = null;
      } else if (becameCheckinUnlocked) {
        existing.checkinNotificationSentAt = updateNow;
      }
      if (weekdaysChanged) {
        existing.recurrenceDaysOfWeek = nextRepeatDays;
      }

      await existing.save();
    }

    let updatedFutureCount = 0;
    let addedFutureCount = 0;
    let removedFutureCount = 0;
    let skippedFutureCount = 0;
    let fallbackResultBookingId: string | null = null;

    // Propagate ALL edited fields (including weekday changes) to all upcoming occurrences of this recurring series
    if (isApplyingSeries && brasiliaNow) {
      const { dateISO: todayBrasilia, timeHHMM: nowTimeBrasilia } = brasiliaNow;

      const futureBookings = await this.bookingModel
        .find({
          recurrenceGroupId: existing.recurrenceGroupId,
          _id: { $ne: existing._id },
          status: { $ne: BookingStatus.COMPLETED },
          $or: [
            { date: { $gt: todayBrasilia } },
            { date: todayBrasilia, startTime: { $gt: nowTimeBrasilia } },
          ],
        })
        .exec();

      // Determine the earliest date of the series before removing any occurrences (only when weekdays changed)
      let earliestSeriesDate: string | null = null;
      if (weekdaysChanged) {
        const firstInSeries = await this.bookingModel
          .findOne({ recurrenceGroupId: existing.recurrenceGroupId })
          .sort({ date: 1 })
          .select('date')
          .exec();
        earliestSeriesDate = firstInSeries?.date ?? existing.date;
      }

      const nextWeekdaySet = new Set(nextRepeatDays);
      const removedWeekdayBookings = weekdaysChanged
        ? futureBookings.filter(
            (f) => !nextWeekdaySet.has(this.parseUTCDate(f.date).getUTCDay()),
          )
        : [];
      const keptFutureBookings = weekdaysChanged
        ? futureBookings.filter((f) =>
            nextWeekdaySet.has(this.parseUTCDate(f.date).getUTCDay()),
          )
        : futureBookings;

      // Remove future occurrences whose weekday is no longer in the recurrence
      if (weekdaysChanged) {
        const idsToDelete: Types.ObjectId[] = removedWeekdayBookings.map(
          (b) => b._id,
        );
        if (willRemoveExistingForWeekdayChange) {
          idsToDelete.push(existing._id);
        }
        if (idsToDelete.length > 0) {
          await this.bookingModel
            .deleteMany({ _id: { $in: idsToDelete } })
            .exec();
          removedFutureCount = idsToDelete.length;
        }
      }

      const scheduleChanged =
        court._id.toString() !== previousCourtId ||
        startTime !== previousStartTime ||
        endTime !== previousEndTime;

      const conflictDateSet = new Set<string>();
      if (
        scheduleChanged &&
        status !== BookingStatus.CANCELLED &&
        keptFutureBookings.length > 0
      ) {
        const futureDates = Array.from(
          new Set(keptFutureBookings.map((f) => f.date)),
        );
        const excludeIds = [
          existing._id,
          ...keptFutureBookings.map((f) => f._id),
        ];
        const conflicts = await this.bookingModel
          .find({
            court: court._id,
            date: { $in: futureDates },
            _id: { $nin: excludeIds },
            status: { $ne: BookingStatus.CANCELLED },
            startTime: { $lt: endTime },
            endTime: { $gt: startTime },
          })
          .select('date')
          .exec();

        for (const conflict of conflicts) {
          conflictDateSet.add(conflict.date);
        }
      }

      const preIds = studentObjectIds.map((idObj) => idObj.toString());
      const removedPreIdSet = new Set(
        previousStudentIds.filter((prevId) => !enrolledIdSet.has(prevId)),
      );

      const futureIdsNeedingWaitlistPromotion: string[] = [];

      for (const future of keptFutureBookings) {
        if (scheduleChanged) {
          if (conflictDateSet.has(future.date)) {
            skippedFutureCount += 1;
          } else {
            future.court = court._id;
            future.startTime = startTime;
            future.endTime = endTime;
          }
        }

        if (dto.classLevel !== undefined) future.classLevel = dto.classLevel;
        if (dto.classType !== undefined) future.classType = dto.classType;
        if (dto.coachName !== undefined) {
          future.coachName = dto.coachName.trim();
        }
        if (dto.notes !== undefined) future.notes = dto.notes.trim();

        if (dto.status !== undefined) {
          future.status = status;
          future.cancellationReason = nextCancellationReason;
        }

        future.checkinOpenDaysBefore = nextCheckinDaysBefore;
        future.checkinOpenTime = nextCheckinOpenTime;
        future.checkinOpensAt = this.computeCheckinOpensAt(
          future.date,
          future.startTime,
          nextCheckinDaysBefore,
          nextCheckinOpenTime,
        );
        if (
          future.checkinOpensAt &&
          future.checkinOpensAt.getTime() > updateNow.getTime()
        ) {
          future.checkinNotificationSentAt = null;
        }

        if (weekdaysChanged) {
          future.recurrenceDaysOfWeek = nextRepeatDays;
        }

        if (dto.studentIds !== undefined) {
          const prevFutureCount = future.students?.length ?? 0;
          future.preEnrolledStudents = studentObjectIds;
          const keptStudents = (future.students ?? []).filter(
            (s) => !removedPreIdSet.has(s.toString()),
          );
          const hadRemoved = keptStudents.length < prevFutureCount;
          const currentIds = new Set(keptStudents.map((s) => s.toString()));
          const mergedStudents: Types.ObjectId[] = [...keptStudents];
          const futureMax = future.maxStudents || MAX_STUDENTS_PER_CLASS;
          const reservedForWaitlist = hadRemoved
            ? Math.min(
                prevFutureCount - keptStudents.length,
                (future.waitlist ?? []).length,
              )
            : 0;
          const mergeLimit = Math.max(0, futureMax - reservedForWaitlist);

          for (const pid of preIds) {
            if (!currentIds.has(pid) && mergedStudents.length < mergeLimit) {
              mergedStudents.push(new Types.ObjectId(pid));
              currentIds.add(pid);
            }
          }
          future.students = mergedStudents;
          future.waitlist = (future.waitlist ?? []).filter(
            (entry) => !currentIds.has(entry.student.toString()),
          );

          if (
            hadRemoved &&
            future.waitlist.length > 0 &&
            future.students.length < futureMax &&
            future.status !== BookingStatus.CANCELLED &&
            future.status !== BookingStatus.COMPLETED
          ) {
            futureIdsNeedingWaitlistPromotion.push(future._id.toString());
          }
        }
      }

      const CHUNK_SIZE = 20;
      for (let i = 0; i < keptFutureBookings.length; i += CHUNK_SIZE) {
        await Promise.all(
          keptFutureBookings.slice(i, i + CHUNK_SIZE).map((f) => f.save()),
        );
      }

      for (const futureBookingId of futureIdsNeedingWaitlistPromotion) {
        await this.promoteFromWaitlist(futureBookingId);
      }

      updatedFutureCount = keptFutureBookings.length;

      // Create missing future occurrences for newly added weekdays
      if (weekdaysChanged) {
        const minFutureDate =
          startTime > nowTimeBrasilia
            ? todayBrasilia
            : this.addDaysISO(todayBrasilia, 1);

        const rangeStartISO =
          earliestSeriesDate && earliestSeriesDate > minFutureDate
            ? earliestSeriesDate
            : minFutureDate;

        const latestKnownDate = futureBookings.reduce(
          (max, b) => (b.date > max ? b.date : max),
          existing.date,
        );
        const rangeEndISO =
          existing.recurrenceEndDate &&
          existing.recurrenceEndDate >= latestKnownDate
            ? existing.recurrenceEndDate
            : latestKnownDate >= rangeStartISO
              ? latestKnownDate
              : this.addDaysISO(rangeStartISO, 364);

        const existingDatesSet = new Set<string>(
          keptFutureBookings.map((b) => b.date),
        );
        if (!willRemoveExistingForWeekdayChange) {
          existingDatesSet.add(existing.date);
        }

        let insertedDocs: Array<{ _id: Types.ObjectId }> = [];

        if (rangeEndISO >= rangeStartISO) {
          const candidateDates = this.generateRecurringDates(
            rangeStartISO,
            rangeEndISO,
            nextRepeatDays,
          ).filter((d) => !existingDatesSet.has(d));

          if (candidateDates.length > 0) {
            const newConflictDateSet = new Set<string>();
            if (status !== BookingStatus.CANCELLED) {
              const newConflicts = await this.bookingModel
                .find({
                  court: court._id,
                  date: { $in: candidateDates },
                  status: { $ne: BookingStatus.CANCELLED },
                  startTime: { $lt: endTime },
                  endTime: { $gt: startTime },
                })
                .select('date')
                .exec();

              for (const conflict of newConflicts) {
                newConflictDateSet.add(conflict.date);
              }
            }

            const datesToInsert: string[] = [];
            for (const candidateDate of candidateDates) {
              if (newConflictDateSet.has(candidateDate)) {
                skippedFutureCount += 1;
              } else {
                datesToInsert.push(candidateDate);
              }
            }

            if (datesToInsert.length > 0) {
              const preEnrolledForNew =
                dto.studentIds !== undefined
                  ? studentObjectIds
                  : (existing.preEnrolledStudents ?? studentObjectIds);

              const docsToInsert = datesToInsert.map((targetDate) => ({
                court: court._id,
                students: preEnrolledForNew,
                preEnrolledStudents: preEnrolledForNew,
                waitlist: [],
                withdrawalHistory: [],
                maxStudents: existing.maxStudents || MAX_STUDENTS_PER_CLASS,
                classLevel: nextClassLevel,
                classType: nextClassType,
                date: targetDate,
                startTime,
                endTime,
                coachName: nextCoachName,
                status,
                cancellationReason: nextCancellationReason,
                notes: nextNotes,
                recurrenceGroupId: existing.recurrenceGroupId,
                recurrenceDaysOfWeek: nextRepeatDays,
                recurrenceEndDate: rangeEndISO,
                checkinOpenDaysBefore: nextCheckinDaysBefore,
                checkinOpenTime: nextCheckinOpenTime,
                checkinOpensAt: this.computeCheckinOpensAt(
                  targetDate,
                  startTime,
                  nextCheckinDaysBefore,
                  nextCheckinOpenTime,
                ),
              }));

              insertedDocs = await this.bookingModel.insertMany(docsToInsert);
              addedFutureCount = docsToInsert.length;
            }
          }
        }

        // Keep recurrenceDaysOfWeek in sync on all remaining documents of the series (including past occurrences)
        await this.bookingModel
          .updateMany(
            { recurrenceGroupId: existing.recurrenceGroupId },
            { $set: { recurrenceDaysOfWeek: nextRepeatDays } },
          )
          .exec();

        if (willRemoveExistingForWeekdayChange) {
          if (insertedDocs.length > 0) {
            fallbackResultBookingId = insertedDocs[0]._id.toString();
          } else if (keptFutureBookings.length > 0) {
            fallbackResultBookingId = keptFutureBookings[0]._id.toString();
          }
        }
      }
    }

    // Send email + WhatsApp notifications, record withdrawals, and auto-promote from waitlist for the edited booking
    if (!willRemoveExistingForWeekdayChange) {
      const becameCancelled =
        previousStatus !== BookingStatus.CANCELLED &&
        status === BookingStatus.CANCELLED;
      const manuallyPromotedIdSet = new Set(manuallyPromotedWaitlistIds);
      let addedIdSet = new Set<string>();

      if (becameCancelled && previousStudentIds.length > 0) {
        const affectedStudents = await this.studentModel
          .find({ _id: { $in: previousStudentIds } })
          .exec();
        await this.notifyClassCancelled(affectedStudents ?? [], {
          bookingId: existing._id.toString(),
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
        status !== BookingStatus.COMPLETED
      ) {
        const removedIds = previousStudentIds.filter(
          (prevId) => !enrolledIdSet.has(prevId),
        );
        const addedIds = Array.from(enrolledIdSet).filter(
          (idStr) =>
            !previousStudentIdSet.has(idStr) &&
            !manuallyPromotedIdSet.has(idStr),
        );
        addedIdSet = new Set(addedIds);

        if (removedIds.length > 0) {
          const removedStudents = await this.studentModel
            .find({ _id: { $in: removedIds } })
            .exec();

          const promotedStudents = await this.promoteFromWaitlist(
            existing._id.toString(),
          );

          const withdrawalEntries: WithdrawalRecord[] = (
            removedStudents ?? []
          ).map((student, index) => ({
            student: student._id,
            studentName: student.name,
            removedAt: new Date(),
            removedBy: 'admin',
            promotedStudentName: promotedStudents[index]?.name ?? '',
          }));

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

          await this.notifyStudentsRemovedByStaff(removedStudents ?? [], {
            bookingId: existing._id.toString(),
            courtName: court.name,
            date: existing.date,
            startTime: existing.startTime,
            endTime: existing.endTime,
            classLevel: existing.classLevel,
          });
        }

        if (addedIds.length > 0) {
          const addedStudents = await this.studentModel
            .find({ _id: { $in: addedIds } })
            .exec();
          await this.notifyEnrollmentChanged(addedStudents ?? [], 'added', {
            bookingId: existing._id.toString(),
            courtName: court.name,
            date: existing.date,
            startTime: existing.startTime,
            endTime: existing.endTime,
            classLevel: existing.classLevel,
            coachName: existing.coachName,
          });
        }
      }

      if (
        manuallyPromotedWaitlistIds.length > 0 &&
        status !== BookingStatus.CANCELLED &&
        status !== BookingStatus.COMPLETED
      ) {
        const manuallyPromotedStudents = await this.studentModel
          .find({ _id: { $in: manuallyPromotedWaitlistIds } })
          .exec();
        await this.notifyPromotedStudents(manuallyPromotedStudents ?? [], {
          bookingId: existing._id.toString(),
          courtName: court.name,
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
          classLevel: existing.classLevel,
        });
      }

      const coachChanged =
        dto.coachName !== undefined &&
        nextCoachName !== previousCoachName &&
        status !== BookingStatus.CANCELLED &&
        status !== BookingStatus.COMPLETED;

      if (coachChanged) {
        const coachRecipientIds = Array.from(enrolledIdSet).filter(
          (idStr) => !addedIdSet.has(idStr) && !manuallyPromotedIdSet.has(idStr),
        );
        if (coachRecipientIds.length > 0) {
          const coachRecipients = await this.studentModel
            .find({ _id: { $in: coachRecipientIds } })
            .exec();
          await this.notifyCoachChanged(coachRecipients ?? [], {
            bookingId: existing._id.toString(),
            courtName: court.name,
            date: existing.date,
            startTime: existing.startTime,
            endTime: existing.endTime,
            classLevel: existing.classLevel,
            previousCoachName,
            newCoachName: nextCoachName,
          });
        }
      }

      if (
        becameCheckinUnlocked &&
        (studentObjectIds.length <
          (existing.maxStudents || MAX_STUDENTS_PER_CLASS) ||
          enrolledIdSet.size > 0)
      ) {
        await this.notifyCheckinOpenedForBookings([
          {
            bookingId: existing._id.toString(),
            maxStudents: existing.maxStudents || MAX_STUDENTS_PER_CLASS,
            notifyPreEnrolled: true,
            courtName: court.name,
            date: existing.date,
            startTime: existing.startTime,
            endTime: existing.endTime,
            classLevel: existing.classLevel,
            coachName: existing.coachName,
            enrolledStudentIds: enrolledIdSet,
          },
        ]);
      }
    }

    const resultId = willRemoveExistingForWeekdayChange
      ? fallbackResultBookingId
      : existing._id.toString();

    const serialized = resultId
      ? await this.findOne(resultId, 'admin')
      : {
          _id: existing._id.toString(),
          recurrenceGroupId: existing.recurrenceGroupId,
          recurrenceDaysOfWeek: nextRepeatDays,
        };

    if (isApplyingSeries) {
      return {
        ...serialized,
        updatedFutureCount,
        addedFutureCount,
        removedFutureCount,
        skippedFutureCount,
      };
    }
    return serialized;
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

    const wasOnWaitlist = (booking.waitlist ?? []).some(
      (entry) => entry.student.toString() === student._id.toString(),
    );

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
        { returnDocument: 'after' },
      )
      .exec();

    if (!updated) {
      throw new BadRequestException(
        `Não foi possível inserir o aluno: a aula atingiu o limite máximo de ${maxStudents} alunos.`,
      );
    }

    const court = await this.courtModel.findById(booking.court).exec();
    const classInfo = {
      bookingId: booking._id.toString(),
      courtName: court?.name ?? 'Quadra',
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      classLevel: booking.classLevel,
    };

    if (wasOnWaitlist) {
      await this.notifyPromotedStudents([student], classInfo);
    } else {
      await this.notifyEnrollmentChanged([student], 'added', {
        ...classInfo,
        coachName: booking.coachName,
      });
    }

    return this.findOne(bookingId, visibility);
  }

  async addStudentToWaitlistByStaff(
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
        `O aluno "${student.name}" está inativo e não pode ser inserido na fila de espera.`,
      );
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException(
        'Não é possível inserir alunos na fila de espera de uma aula cancelada.',
      );
    }
    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Não é possível inserir alunos na fila de espera de uma aula já concluída.',
      );
    }

    const studentIdStr = student._id.toString();
    const alreadyEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === studentIdStr,
    );
    if (alreadyEnrolled) {
      throw new ConflictException(
        `"${student.name}" já está inscrito nesta aula.`,
      );
    }

    const alreadyWaitlisted = (booking.waitlist ?? []).some(
      (entry) => entry.student.toString() === studentIdStr,
    );
    if (alreadyWaitlisted) {
      throw new ConflictException(
        `"${student.name}" já está na fila de espera desta aula.`,
      );
    }

    const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    if ((booking.students?.length ?? 0) < maxStudents) {
      throw new BadRequestException(
        'Ainda há vagas disponíveis nesta aula. Insira o aluno diretamente na lista de inscritos.',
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

    return this.findOne(bookingId, visibility);
  }

  async removeStudentFromBooking(
    bookingId: string,
    studentId: string,
    visibility: BookingVisibility = 'admin',
  ) {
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
    if (existing.status === BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Não é possível remover alunos de uma aula já concluída.',
      );
    }

    const wasEnrolled = (existing.students ?? []).some(
      (id) => id.toString() === studentId,
    );

    await this.bookingModel
      .updateOne(
        { _id: existing._id },
        {
          $pull: {
            students: new Types.ObjectId(studentId),
            externalCheckinStudents: new Types.ObjectId(studentId),
          },
        },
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
        await this.notifyStudentsRemovedByStaff([removedStudent], {
          bookingId: existing._id.toString(),
          courtName: court?.name ?? 'Quadra',
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
          classLevel: existing.classLevel,
        });
      }
    }

    return this.findOne(bookingId, visibility);
  }

  async setStudentExternalCheckin(
    bookingId: string,
    studentId: string,
    checkedIn: boolean,
    visibility: BookingVisibility = 'coach',
  ) {
    if (!isValidObjectId(bookingId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID da aula ou do aluno inválido.');
    }

    const booking = await this.bookingModel.findById(bookingId).exec();
    if (!booking) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException(
        'Não é possível marcar check-in em uma aula cancelada.',
      );
    }

    const isEnrolled = (booking.students ?? []).some(
      (id) => id.toString() === studentId,
    );
    if (!isEnrolled) {
      throw new BadRequestException('Este aluno não está inscrito nesta aula.');
    }

    const studentObjectId = new Types.ObjectId(studentId);
    await this.bookingModel
      .updateOne(
        { _id: booking._id },
        checkedIn
          ? { $addToSet: { externalCheckinStudents: studentObjectId } }
          : { $pull: { externalCheckinStudents: studentObjectId } },
      )
      .exec();

    return this.findOne(bookingId, visibility);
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

    this.ensureStudentLevelAllowsSelfEnroll(student, booking);
    this.ensureCheckinIsOpen(booking);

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
        { returnDocument: 'after' },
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
    const removedDoc = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, students: studentObjectId },
        {
          $pull: {
            students: studentObjectId,
            externalCheckinStudents: studentObjectId,
          },
        },
        { returnDocument: 'before' },
      )
      .exec();

    if (removedDoc) {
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

    this.ensureStudentLevelAllowsSelfEnroll(student, booking);
    this.ensureCheckinIsOpen(booking);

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

    const waitlistUpdateRes = await this.bookingModel
      .updateOne(
        {
          _id: booking._id,
          students: { $ne: student._id },
          'waitlist.student': { $ne: student._id },
        },
        {
          $push: { waitlist: entry },
        },
      )
      .exec();

    if (waitlistUpdateRes?.matchedCount === 0) {
      throw new ConflictException(
        'Não foi possível entrar na fila de espera porque seu status na aula foi alterado simultaneamente.',
      );
    }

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

  async getClassHistory(queryDto: QueryBookingDto) {
    const todayISO = this.getTodayDateString();
    const filter: Record<string, unknown> = {};

    if (queryDto.date) {
      filter.date = queryDto.date;
    } else if (queryDto.startDate || queryDto.endDate) {
      const dateFilter: Record<string, string> = {};
      if (queryDto.startDate) dateFilter.$gte = queryDto.startDate;
      if (queryDto.endDate) dateFilter.$lte = queryDto.endDate;
      filter.date = dateFilter;
    } else if (queryDto.includeFuture !== 'true') {
      filter.$or = [
        { date: { $lte: todayISO } },
        { status: BookingStatus.COMPLETED },
      ];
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
    if (queryDto.classType) {
      filter.classType = queryDto.classType;
    }
    if (queryDto.status) {
      filter.status = queryDto.status;
    }

    const docs = await this.bookingModel
      .find(filter)
      .populate('court')
      .populate(this.getStudentPopulateOption('admin'))
      .populate(this.getWaitlistPopulateOption('admin'))
      .sort({ date: -1, startTime: -1 })
      .exec();

    let serialized = docs.map((doc) =>
      this.serializeBookingForVisibility(doc, 'admin'),
    );

    const search = queryDto.search?.trim().toLowerCase();
    if (search) {
      serialized = serialized.filter((item) => {
        const court = item.court as { name?: string } | undefined;
        const students = Array.isArray(item.students)
          ? (item.students as Array<{
              name?: string;
              phone?: string;
              email?: string;
            }>)
          : [];
        const coachName =
          typeof item.coachName === 'string' ? item.coachName : '';
        const notes = typeof item.notes === 'string' ? item.notes : '';
        const reason =
          typeof item.cancellationReason === 'string'
            ? item.cancellationReason
            : '';

        return (
          (court?.name ?? '').toLowerCase().includes(search) ||
          coachName.toLowerCase().includes(search) ||
          notes.toLowerCase().includes(search) ||
          reason.toLowerCase().includes(search) ||
          students.some(
            (s) =>
              (s.name ?? '').toLowerCase().includes(search) ||
              (s.phone ?? '').toLowerCase().includes(search) ||
              (s.email ?? '').toLowerCase().includes(search),
          )
        );
      });
    }

    let playedClassesCount = 0;
    let cancelledClassesCount = 0;
    let totalParticipations = 0;

    const attendanceMap = new Map<
      string,
      {
        studentId: string;
        name: string;
        phone: string;
        email: string;
        level: string;
        classesCount: number;
        lastClassDate: string;
        lastClassTime: string;
        classes: Array<{
          _id: string;
          date: string;
          startTime: string;
          endTime: string;
          courtName: string;
          classLevel: string;
        }>;
      }
    >();

    for (const item of serialized) {
      const status = typeof item.status === 'string' ? item.status : '';
      if (status === BookingStatus.CANCELLED) {
        cancelledClassesCount += 1;
        continue;
      }

      playedClassesCount += 1;
      const court = item.court as { name?: string } | undefined;
      const students = Array.isArray(item.students)
        ? (item.students as Array<{
            _id?: Types.ObjectId | string;
            name?: string;
            phone?: string;
            email?: string;
            level?: string;
          }>)
        : [];

      totalParticipations += students.length;

      const classDate = typeof item.date === 'string' ? item.date : '';
      const startTime =
        typeof item.startTime === 'string' ? item.startTime : '';
      const endTime = typeof item.endTime === 'string' ? item.endTime : '';
      const classLevel =
        typeof item.classLevel === 'string' ? item.classLevel : 'Iniciante';
      const rawId = item._id;
      const bookingIdStr =
        typeof rawId === 'string'
          ? rawId
          : rawId instanceof Types.ObjectId
            ? rawId.toString()
            : '';

      for (const s of students) {
        const sid = s._id ? s._id.toString() : '';
        if (!sid) continue;

        const existing = attendanceMap.get(sid);
        const classRef = {
          _id: bookingIdStr,
          date: classDate,
          startTime,
          endTime,
          courtName: court?.name ?? 'Quadra',
          classLevel,
        };

        if (existing) {
          existing.classesCount += 1;
          existing.classes.push(classRef);
          if (
            classDate > existing.lastClassDate ||
            (classDate === existing.lastClassDate &&
              startTime > existing.lastClassTime)
          ) {
            existing.lastClassDate = classDate;
            existing.lastClassTime = startTime;
          }
        } else {
          attendanceMap.set(sid, {
            studentId: sid,
            name: s.name ?? 'Aluno',
            phone: s.phone ?? '',
            email: s.email ?? '',
            level: s.level ?? 'Iniciante',
            classesCount: 1,
            lastClassDate: classDate,
            lastClassTime: startTime,
            classes: [classRef],
          });
        }
      }
    }

    const studentAttendance = Array.from(attendanceMap.values()).sort(
      (a, b) =>
        b.classesCount - a.classesCount ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );

    return {
      classes: serialized,
      summary: {
        totalClasses: serialized.length,
        playedClassesCount,
        cancelledClassesCount,
        totalParticipations,
        uniqueStudentsCount: studentAttendance.length,
      },
      studentAttendance,
    };
  }

  async updateRecurrenceEndDate(bookingId: string, repeatEndDate: string) {
    if (!isValidObjectId(bookingId)) {
      throw new BadRequestException('ID da aula inválido.');
    }

    const existing = await this.bookingModel
      .findById(bookingId)
      .populate('court')
      .exec();
    if (!existing) {
      throw new NotFoundException('Aula não encontrada.');
    }
    if (!existing.recurrenceGroupId) {
      throw new BadRequestException(
        'Esta aula não faz parte de uma série recorrente.',
      );
    }

    const groupId = existing.recurrenceGroupId;
    const seriesBookings = await this.bookingModel
      .find({ recurrenceGroupId: groupId })
      .sort({ date: 1 })
      .exec();

    if (seriesBookings.length === 0) {
      throw new NotFoundException('Série recorrente não encontrada.');
    }

    const firstDate = seriesBookings[0].date;
    const lastDate = seriesBookings[seriesBookings.length - 1].date;

    if (repeatEndDate < firstDate) {
      throw new BadRequestException(
        `A data de término não pode ser anterior ao início da série (${firstDate}).`,
      );
    }
    if (this.diffDaysISO(firstDate, repeatEndDate) > 730) {
      throw new BadRequestException(
        'A repetição pode cobrir no máximo 2 anos (730 dias) a partir da data inicial.',
      );
    }

    let removedCount = 0;
    let addedCount = 0;

    // Remove occurrences strictly after the new end date
    const toRemove = await this.bookingModel
      .find({ recurrenceGroupId: groupId, date: { $gt: repeatEndDate } })
      .populate('court')
      .populate('students')
      .exec();

    if (toRemove.length > 0) {
      const idsToDelete = toRemove.map((b) => b._id);
      await this.bookingModel
        .deleteMany({ _id: { $in: idsToDelete } })
        .exec();
      removedCount = toRemove.length;

      for (const removed of toRemove) {
        const enrolled = (removed.students ?? []) as unknown as Student[];
        const court = removed.court as unknown as Court;
        if (
          removed.status !== BookingStatus.CANCELLED &&
          removed.status !== BookingStatus.COMPLETED &&
          enrolled.length > 0
        ) {
          await this.notifyClassCancelled(enrolled, {
            courtName: court?.name ?? 'Quadra',
            date: removed.date,
            startTime: removed.startTime,
            endTime: removed.endTime,
            classLevel: removed.classLevel,
            reason:
              'Data de término da turma recorrente antecipada pela administração.',
          });
        }
      }
    }

    // Extend occurrences if the new end date is later than the current last occurrence
    const repeatDays = existing.recurrenceDaysOfWeek ?? [];
    if (repeatEndDate > lastDate && repeatDays.length > 0) {
      const nextStart = this.addDaysISO(lastDate, 1);
      const extraDates = this.generateRecurringDates(
        nextStart,
        repeatEndDate,
        repeatDays,
      );

      if (extraDates.length > 0) {
        const courtObj = existing.court as unknown as { _id: Types.ObjectId };
        const courtId = courtObj?._id ?? existing.court;
        const conflicts = await this.bookingModel
          .find({
            court: courtId,
            date: { $in: extraDates },
            status: { $ne: BookingStatus.CANCELLED },
            startTime: { $lt: existing.endTime },
            endTime: { $gt: existing.startTime },
          })
          .select('date')
          .exec();

        const conflictDates = new Set(conflicts.map((c) => c.date));
        const datesToInsert = extraDates.filter((d) => !conflictDates.has(d));

        if (datesToInsert.length > 0) {
          const preEnrolled = existing.preEnrolledStudents ?? [];
          const checkinOpenDaysBefore = existing.checkinOpenDaysBefore ?? null;
          const checkinOpenTime = existing.checkinOpenTime ?? '';
          const now = new Date();
          const docs = datesToInsert.map((date) => {
            const occurrenceOpensAt = this.computeCheckinOpensAt(
              date,
              existing.startTime,
              checkinOpenDaysBefore,
              checkinOpenTime,
            );
            const isFutureScheduledRelease = Boolean(
              occurrenceOpensAt && occurrenceOpensAt.getTime() > now.getTime(),
            );
            return {
              court: courtId,
              students: preEnrolled,
              preEnrolledStudents: preEnrolled,
              waitlist: [],
              withdrawalHistory: [],
              maxStudents: existing.maxStudents || MAX_STUDENTS_PER_CLASS,
              classLevel: existing.classLevel,
              classType: existing.classType ?? ClassType.AULA,
              date,
              startTime: existing.startTime,
              endTime: existing.endTime,
              coachName: existing.coachName ?? '',
              status: BookingStatus.CONFIRMED,
              cancellationReason: '',
              notes: existing.notes ?? '',
              recurrenceGroupId: groupId,
              recurrenceDaysOfWeek: repeatDays,
              recurrenceEndDate: repeatEndDate,
              checkinOpenDaysBefore,
              checkinOpenTime,
              checkinOpensAt: occurrenceOpensAt,
              checkinNotificationSentAt: isFutureScheduledRelease ? null : now,
            };
          });
          await this.bookingModel.insertMany(docs);
          addedCount = docs.length;
        }
      }
    }

    await this.bookingModel
      .updateMany(
        { recurrenceGroupId: groupId },
        { $set: { recurrenceEndDate: repeatEndDate } },
      )
      .exec();

    return {
      updated: true,
      recurrenceGroupId: groupId,
      recurrenceEndDate: repeatEndDate,
      addedCount,
      removedCount,
    };
  }

  async remove(
    id: string,
    scope: 'single' | 'future' = 'single',
  ): Promise<{ deleted: boolean; id: string; deletedCount: number }> {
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

    if (scope === 'future' && existing.recurrenceGroupId) {
      const { dateISO: todayBrasilia, timeHHMM: nowTimeBrasilia } =
        this.getBrasiliaNowParts();

      const targets = await this.bookingModel
        .find({
          recurrenceGroupId: existing.recurrenceGroupId,
          status: { $ne: BookingStatus.COMPLETED },
          $or: [
            { date: { $gt: todayBrasilia } },
            { date: todayBrasilia, startTime: { $gt: nowTimeBrasilia } },
          ],
        })
        .sort({ date: 1, startTime: 1 })
        .populate('court')
        .populate('students')
        .exec();

      if (targets.length === 0) {
        return { deleted: true, id, deletedCount: 0 };
      }

      const idsToDelete = targets.map((t) => t._id);
      await this.bookingModel
        .deleteMany({ _id: { $in: idsToDelete } })
        .exec();

      // Update recurrenceEndDate on any remaining earlier occurrences to the last kept date
      const latestRemaining = await this.bookingModel
        .findOne({ recurrenceGroupId: existing.recurrenceGroupId })
        .sort({ date: -1 })
        .select('date')
        .exec();

      const newEndDate =
        latestRemaining?.date ?? this.addDaysISO(todayBrasilia, -1);
      await this.bookingModel
        .updateMany(
          { recurrenceGroupId: existing.recurrenceGroupId },
          { $set: { recurrenceEndDate: newEndDate } },
        )
        .exec();

      // Deduplicate affected students across all removed future occurrences to avoid notification spam and HTTP timeouts
      const affectedStudentMap = new Map<string, NotifiableStudent>();
      let firstAffectedTarget: (typeof targets)[number] | null = null;

      for (const target of targets) {
        if (target.status === BookingStatus.CANCELLED) continue;
        const enrolledStudents = (target.students ?? []) as unknown as Student[];
        if (enrolledStudents.length === 0) continue;

        if (!firstAffectedTarget) {
          firstAffectedTarget = target;
        }
        for (const s of enrolledStudents) {
          const key =
            (s as unknown as { _id?: Types.ObjectId | string })._id?.toString() ||
            s.email ||
            s.name;
          if (!affectedStudentMap.has(key)) {
            affectedStudentMap.set(key, {
              name: s.name,
              email: s.email,
              phone: s.phone,
              whatsappNotifications: s.whatsappNotifications,
            });
          }
        }
      }

      if (firstAffectedTarget && affectedStudentMap.size > 0) {
        const court = firstAffectedTarget.court as unknown as Court;
        void this.notifyClassCancelled(Array.from(affectedStudentMap.values()), {
          courtName: court?.name ?? 'Quadra',
          date: firstAffectedTarget.date,
          startTime: firstAffectedTarget.startTime,
          endTime: firstAffectedTarget.endTime,
          classLevel: firstAffectedTarget.classLevel,
          reason: `Série recorrente encerrada (${targets.length} aula(s) futura(s) removida(s) pela administração).`,
        }).catch(() => undefined);
      }

      return { deleted: true, id, deletedCount: targets.length };
    }

    const enrolledStudents = (existing.students ?? []) as unknown as Student[];
    const court = existing.court as unknown as Court;

    await this.bookingModel.deleteOne({ _id: existing._id }).exec();

    if (
      existing.status !== BookingStatus.CANCELLED &&
      existing.status !== BookingStatus.COMPLETED &&
      enrolledStudents.length > 0
    ) {
      await this.notifyClassCancelled(enrolledStudents, {
        courtName: court?.name ?? 'Quadra',
        date: existing.date,
        startTime: existing.startTime,
        endTime: existing.endTime,
        classLevel: existing.classLevel,
        reason: 'Aula removida da grade pela administração.',
      });
    }

    return { deleted: true, id, deletedCount: 1 };
  }

  async removeAll(): Promise<{ deleted: boolean; deletedCount: number }> {
    const result = await this.bookingModel.deleteMany({}).exec();
    return {
      deleted: true,
      deletedCount: result.deletedCount ?? 0,
    };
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
      this.courtModel.find().sort({ displayOrder: 1, number: 1 }).exec(),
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
        this.courtModel.find().sort({ displayOrder: 1, number: 1 }).exec(),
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
      const rawRef = entry.student as unknown as
        | Types.ObjectId
        | { _id?: Types.ObjectId };
      const entryStudentId =
        rawRef && typeof rawRef === 'object' && '_id' in rawRef && rawRef._id
          ? rawRef._id
          : (entry.student as Types.ObjectId);
      const candidateIdStr = entryStudentId.toString();

      if (enrolledIds.has(candidateIdStr)) {
        continue;
      }

      if (enrolledIds.size >= maxStudents) {
        remainingWaitlist.push(entry);
        continue;
      }

      const candidate = await this.studentModel.findById(entryStudentId).exec();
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
      try {
        await booking.save();
      } catch {
        await this.bookingModel
          .updateOne(
            { _id: booking._id },
            {
              $set: {
                students: booking.students,
                waitlist: remainingWaitlist,
              },
            },
          )
          .exec();
      }
    }

    const court = booking.court as unknown as Court;
    await this.notifyPromotedStudents(promoted, {
      bookingId: booking._id.toString(),
      courtName: court?.name ?? 'Quadra',
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      classLevel: booking.classLevel,
    });

    return promoted;
  }

  async processRecentlyOpenedCheckins(
    referenceDate: Date = new Date(),
  ): Promise<number> {
    const windowStart = new Date(
      referenceDate.getTime() - CHECKIN_OPENED_LOOKBACK_MS,
    );

    const candidates = await this.bookingModel
      .find({
        status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
        checkinNotificationSentAt: null,
        checkinOpensAt: {
          $ne: null,
          $lte: referenceDate,
          $gte: windowStart,
        },
      })
      .populate('court')
      .sort({ date: 1, startTime: 1 })
      .exec();

    if (!candidates || candidates.length === 0) {
      return 0;
    }

    const claimedCandidates: CheckinOpenedCandidate[] = [];

    for (const booking of candidates) {
      const maxStudents = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
      const enrolledIds = (booking.students ?? []).map((id) => id.toString());
      if (
        (enrolledIds.length >= maxStudents && enrolledIds.length === 0) ||
        !this.isClassNotStartedYet(booking.date, booking.startTime, referenceDate)
      ) {
        continue;
      }

      // Atomically claim the booking so concurrent instances never double-notify
      const claimed = await this.bookingModel
        .findOneAndUpdate(
          {
            _id: booking._id,
            checkinNotificationSentAt: null,
          },
          { $set: { checkinNotificationSentAt: referenceDate } },
          { returnDocument: 'after' },
        )
        .exec();

      if (!claimed) continue;

      const court = booking.court as unknown as Court;
      claimedCandidates.push({
        bookingId: booking._id.toString(),
        maxStudents,
        notifyPreEnrolled: true,
        courtName: court?.name ?? 'Quadra',
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        classLevel: booking.classLevel,
        coachName: booking.coachName,
        enrolledStudentIds: new Set(enrolledIds),
      });
    }

    if (claimedCandidates.length === 0) {
      return 0;
    }

    await this.notifyCheckinOpenedForBookings(claimedCandidates);
    return claimedCandidates.length;
  }

  async getQuickActionState(token: string): Promise<QuickClassActionState> {
    const { bookingId, studentId } = await this.verifyQuickActionToken(token);
    const [booking, student] = await Promise.all([
      this.bookingModel.findById(bookingId).populate('court').exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!booking) {
      throw new NotFoundException('Aula não encontrada ou já removida.');
    }
    if (!student) {
      throw new NotFoundException('Cadastro de aluno não encontrado.');
    }

    const court = booking.court as unknown as Court | null;
    const studentIdStr = student._id.toString();
    const rawStudents = booking.students ?? [];
    const rawWaitlist = [...(booking.waitlist ?? [])].sort(
      (a, b) =>
        new Date(a.joinedAt ?? 0).getTime() -
        new Date(b.joinedAt ?? 0).getTime(),
    );

    const isEnrolled = rawStudents.some((id) => id.toString() === studentIdStr);
    const wlIdx = rawWaitlist.findIndex(
      (entry) => entry.student.toString() === studentIdStr,
    );
    const checkinOpensAtDate = booking.checkinOpensAt
      ? booking.checkinOpensAt instanceof Date
        ? booking.checkinOpensAt
        : new Date(booking.checkinOpensAt)
      : null;
    const isCheckinOpen =
      !checkinOpensAtDate ||
      Number.isNaN(checkinOpensAtDate.getTime()) ||
      Date.now() >= checkinOpensAtDate.getTime();

    return {
      bookingId: booking._id.toString(),
      studentName: student.name,
      studentActive: Boolean(student.active),
      studentLevel: student.level,
      levelRestricted: isBeginnerSelfEnrollBlocked(
        student.level,
        booking.classLevel,
      ),
      court: {
        _id:
          (court as unknown as { _id?: Types.ObjectId | string })?._id?.toString() ??
          '',
        name: court?.name ?? 'Quadra',
        number: court?.number ?? 1,
      },
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      classLevel: booking.classLevel || 'Iniciante',
      classType: booking.classType || 'Aula',
      coachName: booking.coachName ?? '',
      status: booking.status,
      cancellationReason: booking.cancellationReason ?? '',
      enrolledCount: rawStudents.length,
      maxStudents: booking.maxStudents || MAX_STUDENTS_PER_CLASS,
      waitlistCount: rawWaitlist.length,
      isCheckinOpen,
      checkinOpensAt:
        checkinOpensAtDate && !Number.isNaN(checkinOpensAtDate.getTime())
          ? checkinOpensAtDate.toISOString()
          : null,
      isEnrolled,
      waitlistPosition: wlIdx >= 0 ? wlIdx + 1 : 0,
    };
  }

  async quickActionCheckIn(token: string): Promise<QuickClassActionState> {
    const { bookingId, studentId } = await this.verifyQuickActionToken(token);
    await this.checkIn(bookingId, studentId);
    return this.getQuickActionState(token);
  }

  async quickActionCheckOut(token: string): Promise<QuickClassActionState> {
    const { bookingId, studentId } = await this.verifyQuickActionToken(token);
    await this.checkOut(bookingId, studentId);
    return this.getQuickActionState(token);
  }

  async quickActionJoinWaitlist(token: string): Promise<QuickClassActionState> {
    const { bookingId, studentId } = await this.verifyQuickActionToken(token);
    await this.joinWaitlist(bookingId, studentId);
    return this.getQuickActionState(token);
  }

  async quickActionLeaveWaitlist(
    token: string,
  ): Promise<QuickClassActionState> {
    const { bookingId, studentId } = await this.verifyQuickActionToken(token);
    await this.leaveWaitlist(bookingId, studentId, 'student');
    return this.getQuickActionState(token);
  }

  private ensureStudentLevelAllowsSelfEnroll(
    student: Pick<Student, 'level'>,
    booking: Pick<Booking, 'classLevel'>,
  ): void {
    if (isBeginnerSelfEnrollBlocked(student.level, booking.classLevel)) {
      throw new ForbiddenException(
        `Alunos de nível ${student.level} não podem se inscrever por conta própria em aulas de nível ${booking.classLevel}. Solicite à recepção, professor ou administrador.`,
      );
    }
  }

  private async buildQuickActionUrl(
    bookingId: string | undefined,
    studentId: Types.ObjectId | string | undefined,
    dateISO?: string,
    endTime?: string,
  ): Promise<string | undefined> {
    const baseAppUrl = (this.configService.get<string>('APP_URL') ?? '')
      .trim()
      .replace(/\/+$/, '');
    if (!baseAppUrl || !bookingId || !studentId) {
      return undefined;
    }

    let expiresInSeconds = 48 * 60 * 60;
    if (dateISO && endTime) {
      const classEnd = new Date(`${dateISO}T${endTime}:00-03:00`);
      if (!Number.isNaN(classEnd.getTime())) {
        const untilClassEndsPlus2h = Math.ceil(
          (classEnd.getTime() + 2 * 60 * 60 * 1000 - Date.now()) / 1000,
        );
        expiresInSeconds = Math.min(
          MAX_QUICK_ACTION_TTL_SECONDS,
          Math.max(MIN_QUICK_ACTION_TTL_SECONDS, untilClassEndsPlus2h),
        );
      }
    }

    try {
      const token = await this.jwtService.signAsync(
        {
          purpose: QUICK_ACTION_TOKEN_PURPOSE,
          sub: studentId.toString(),
          bookingId,
        },
        { expiresIn: expiresInSeconds },
      );
      return `${baseAppUrl}/aula-rapida?t=${encodeURIComponent(token)}`;
    } catch {
      return undefined;
    }
  }

  private async verifyQuickActionToken(
    token: string,
  ): Promise<{ bookingId: string; studentId: string }> {
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException(
        'Link inválido ou expirado. Acesse sua conta no site para gerenciar sua vaga.',
      );
    }

    try {
      const payload = await this.jwtService.verifyAsync<{
        purpose?: string;
        sub?: string;
        bookingId?: string;
      }>(token, { algorithms: ['HS256'] });

      if (
        payload?.purpose !== QUICK_ACTION_TOKEN_PURPOSE ||
        !payload.sub ||
        !payload.bookingId ||
        !isValidObjectId(payload.sub) ||
        !isValidObjectId(payload.bookingId)
      ) {
        throw new UnauthorizedException(
          'Link inválido ou expirado. Acesse sua conta no site para gerenciar sua vaga.',
        );
      }

      return {
        bookingId: payload.bookingId,
        studentId: payload.sub,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException(
        'Link inválido ou expirado. Acesse sua conta no site para gerenciar sua vaga.',
      );
    }
  }

  private canReceiveWhatsApp(
    student: NotifiableStudent,
    key: keyof StudentWhatsAppNotificationPreferences,
  ): boolean {
    return resolveWhatsAppNotifications(student.whatsappNotifications)[key];
  }

  private isClassNotStartedYet(
    dateISO: string,
    startTime: string,
    referenceDate: Date = new Date(),
  ): boolean {
    const classStart = new Date(`${dateISO}T${startTime}:00-03:00`);
    if (Number.isNaN(classStart.getTime())) return false;
    return classStart.getTime() > referenceDate.getTime();
  }

  private async notifyPromotedStudents(
    students: NotifiableStudent[],
    classInfo: {
      bookingId?: string;
      courtName: string;
      date: string;
      startTime: string;
      endTime: string;
      classLevel?: string;
    },
  ): Promise<void> {
    if (students.length === 0) return;

    await Promise.allSettled(
      students.flatMap((student) => {
        const tasks: Array<Promise<unknown>> = [
          this.mailService.notifyPromotedFromWaitlist({
            student: { name: student.name, email: student.email },
            courtName: classInfo.courtName,
            date: classInfo.date,
            startTime: classInfo.startTime,
            endTime: classInfo.endTime,
            classLevel: classInfo.classLevel,
          }),
        ];
        if (this.canReceiveWhatsApp(student, 'waitlistPromoted')) {
          tasks.push(
            (async () => {
              const actionUrl = await this.buildQuickActionUrl(
                classInfo.bookingId,
                student._id,
                classInfo.date,
                classInfo.endTime,
              );
              return this.whatsAppService.notifyPromotedFromWaitlist({
                student: { name: student.name, phone: student.phone },
                courtName: classInfo.courtName,
                date: classInfo.date,
                startTime: classInfo.startTime,
                endTime: classInfo.endTime,
                classLevel: classInfo.classLevel,
                actionUrl,
              });
            })(),
          );
        }
        return tasks;
      }),
    );
  }

  private async notifyClassCancelled(
    students: NotifiableStudent[],
    classInfo: {
      bookingId?: string;
      courtName: string;
      date: string;
      startTime: string;
      endTime: string;
      classLevel?: string;
      reason?: string;
    },
  ): Promise<void> {
    if (students.length === 0) return;

    const tasks: Array<Promise<unknown>> = [
      this.mailService.notifyClassCancelled({
        students: students.map((s) => ({ name: s.name, email: s.email })),
        courtName: classInfo.courtName,
        date: classInfo.date,
        startTime: classInfo.startTime,
        endTime: classInfo.endTime,
        classLevel: classInfo.classLevel,
        reason: classInfo.reason,
      }),
    ];

    for (const student of students) {
      if (this.canReceiveWhatsApp(student, 'classCancelled')) {
        tasks.push(
          (async () => {
            const actionUrl = await this.buildQuickActionUrl(
              classInfo.bookingId,
              student._id,
              classInfo.date,
              classInfo.endTime,
            );
            return this.whatsAppService.notifyClassCancelled({
              student: { name: student.name, phone: student.phone },
              courtName: classInfo.courtName,
              date: classInfo.date,
              startTime: classInfo.startTime,
              endTime: classInfo.endTime,
              classLevel: classInfo.classLevel,
              reason: classInfo.reason,
              actionUrl,
            });
          })(),
        );
      }
    }

    await Promise.allSettled(tasks);
  }

  private async notifyStudentsRemovedByStaff(
    students: NotifiableStudent[],
    classInfo: {
      bookingId?: string;
      courtName: string;
      date: string;
      startTime: string;
      endTime: string;
      classLevel?: string;
    },
  ): Promise<void> {
    if (students.length === 0) return;

    const tasks: Array<Promise<unknown>> = [
      this.mailService.notifyStudentsRemoved({
        students: students.map((s) => ({ name: s.name, email: s.email })),
        courtName: classInfo.courtName,
        date: classInfo.date,
        startTime: classInfo.startTime,
        endTime: classInfo.endTime,
        classLevel: classInfo.classLevel,
      }),
    ];

    for (const student of students) {
      if (this.canReceiveWhatsApp(student, 'enrollmentChanged')) {
        tasks.push(
          (async () => {
            const actionUrl = await this.buildQuickActionUrl(
              classInfo.bookingId,
              student._id,
              classInfo.date,
              classInfo.endTime,
            );
            return this.whatsAppService.notifyEnrollmentChanged({
              student: { name: student.name, phone: student.phone },
              action: 'removed',
              courtName: classInfo.courtName,
              date: classInfo.date,
              startTime: classInfo.startTime,
              endTime: classInfo.endTime,
              classLevel: classInfo.classLevel,
              actionUrl,
            });
          })(),
        );
      }
    }

    await Promise.allSettled(tasks);
  }

  private async notifyEnrollmentChanged(
    students: NotifiableStudent[],
    action: 'added' | 'removed',
    classInfo: {
      bookingId?: string;
      courtName: string;
      date: string;
      startTime: string;
      endTime: string;
      classLevel?: string;
      coachName?: string;
    },
  ): Promise<void> {
    if (students.length === 0) return;

    const eligible = students.filter((student) =>
      this.canReceiveWhatsApp(student, 'enrollmentChanged'),
    );
    if (eligible.length === 0) return;

    await Promise.allSettled(
      eligible.map(async (student) => {
        const actionUrl = await this.buildQuickActionUrl(
          classInfo.bookingId,
          student._id,
          classInfo.date,
          classInfo.endTime,
        );
        return this.whatsAppService.notifyEnrollmentChanged({
          student: { name: student.name, phone: student.phone },
          action,
          courtName: classInfo.courtName,
          date: classInfo.date,
          startTime: classInfo.startTime,
          endTime: classInfo.endTime,
          classLevel: classInfo.classLevel,
          coachName: classInfo.coachName,
          actionUrl,
        });
      }),
    );
  }

  private async notifyCoachChanged(
    students: NotifiableStudent[],
    classInfo: {
      bookingId?: string;
      courtName: string;
      date: string;
      startTime: string;
      endTime: string;
      classLevel?: string;
      previousCoachName?: string;
      newCoachName?: string;
    },
  ): Promise<void> {
    if (students.length === 0) return;

    const eligible = students.filter((student) =>
      this.canReceiveWhatsApp(student, 'coachChanged'),
    );
    if (eligible.length === 0) return;

    await Promise.allSettled(
      eligible.map(async (student) => {
        const actionUrl = await this.buildQuickActionUrl(
          classInfo.bookingId,
          student._id,
          classInfo.date,
          classInfo.endTime,
        );
        return this.whatsAppService.notifyCoachChanged({
          student: { name: student.name, phone: student.phone },
          courtName: classInfo.courtName,
          date: classInfo.date,
          startTime: classInfo.startTime,
          endTime: classInfo.endTime,
          classLevel: classInfo.classLevel,
          previousCoachName: classInfo.previousCoachName,
          newCoachName: classInfo.newCoachName,
          actionUrl,
        });
      }),
    );
  }

  private async notifyCheckinOpenedForBookings(
    candidates: CheckinOpenedCandidate[],
  ): Promise<void> {
    if (candidates.length === 0) return;

    const levels = Array.from(
      new Set(candidates.map((c) => c.classLevel as StudentLevel)),
    );
    const activeStudents = await this.studentModel
      .find({ active: true, level: { $in: levels } })
      .exec();

    if (!activeStudents || activeStudents.length === 0) return;

    const candidatesByLevel = new Map<string, CheckinOpenedCandidate[]>();
    for (const candidate of candidates) {
      const list = candidatesByLevel.get(candidate.classLevel) ?? [];
      list.push(candidate);
      candidatesByLevel.set(candidate.classLevel, list);
    }

    const tasks: Array<Promise<unknown>> = [];

    for (const student of activeStudents) {
      if (!this.canReceiveWhatsApp(student, 'checkinOpened')) continue;

      const matchingLevelClasses = candidatesByLevel.get(student.level) ?? [];
      if (matchingLevelClasses.length === 0) continue;

      const studentIdStr = student._id.toString();
      const openClassesForStudent: CheckinOpenedClassSummary[] = [];

      for (const item of matchingLevelClasses) {
        const isPreEnrolled = item.enrolledStudentIds.has(studentIdStr);
        if (isPreEnrolled && item.notifyPreEnrolled === false) continue;
        if (!isPreEnrolled && item.enrolledStudentIds.size >= item.maxStudents) {
          continue;
        }
        const actionUrl = await this.buildQuickActionUrl(
          item.bookingId,
          student._id,
          item.date,
          item.endTime,
        );
        openClassesForStudent.push({
          courtName: item.courtName,
          date: item.date,
          startTime: item.startTime,
          endTime: item.endTime,
          classLevel: item.classLevel,
          coachName: item.coachName,
          ...(isPreEnrolled ? { alreadyEnrolled: true } : {}),
          ...(actionUrl ? { actionUrl } : {}),
        });
      }

      if (openClassesForStudent.length > 0) {
        tasks.push(
          this.whatsAppService.notifyCheckinOpened({
            student: { name: student.name, phone: student.phone },
            classes: openClassesForStudent,
          }),
        );
      }
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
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
    const rawCheckinOpensAt = obj.checkinOpensAt;
    const checkinOpensAtDate =
      rawCheckinOpensAt instanceof Date
        ? rawCheckinOpensAt
        : typeof rawCheckinOpensAt === 'string' && rawCheckinOpensAt
          ? new Date(rawCheckinOpensAt)
          : null;
    const isCheckinOpen =
      !checkinOpensAtDate ||
      Number.isNaN(checkinOpensAtDate.getTime()) ||
      Date.now() >= checkinOpensAtDate.getTime();

    const base: Record<string, unknown> = {
      ...obj,
      classType: obj.classType || ClassType.AULA,
      enrolledCount,
      waitlistCount,
      isCheckinOpen,
    };

    // Withdrawal history and external check-in marks are strictly visible ONLY to Admin, Coaches (Professors) and Reception
    if (isStaff) {
      base.withdrawalHistory = rawHistory;
      base.externalCheckinStudents = Array.isArray(obj.externalCheckinStudents)
        ? obj.externalCheckinStudents.map((id) =>
            typeof id === 'object' && id !== null && '_id' in id
              ? String((id as { _id: unknown })._id)
              : String(id),
          )
        : [];
    } else {
      delete base.withdrawalHistory;
      delete base.externalCheckinStudents;
    }

    if (visibility === 'public') {
      base.students = [];
      base.waitlist = [];
      delete base.preEnrolledStudents;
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

    if (endMinutes <= startMinutes) {
      throw new BadRequestException(
        'O horário final da aula deve ser posterior ao horário inicial.',
      );
    }

    if (endMinutes - startMinutes < 15) {
      throw new BadRequestException(
        'A aula deve ter duração mínima de 15 minutos.',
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
    const minutes = Math.min(this.timeToMinutes(time) + 60, 23 * 60 + 59);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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

  private parseUTCDate(iso: string): Date {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }

  private formatUTCDate(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private addDaysISO(iso: string, days: number): string {
    const date = this.parseUTCDate(iso);
    date.setUTCDate(date.getUTCDate() + days);
    return this.formatUTCDate(date);
  }

  private diffDaysISO(startISO: string, endISO: string): number {
    const startMs = this.parseUTCDate(startISO).getTime();
    const endMs = this.parseUTCDate(endISO).getTime();
    return Math.round((endMs - startMs) / (24 * 60 * 60 * 1000));
  }

  private generateRecurringDates(
    startISO: string,
    endISO: string,
    daysOfWeek: number[],
  ): string[] {
    const daySet = new Set(daysOfWeek);
    const dates: string[] = [];
    const cursor = this.parseUTCDate(startISO);
    const endTime = this.parseUTCDate(endISO).getTime();

    while (cursor.getTime() <= endTime) {
      if (daySet.has(cursor.getUTCDay())) {
        dates.push(this.formatUTCDate(cursor));
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return dates;
  }

  private computeCheckinOpensAt(
    classDateISO: string,
    classStartTime: string,
    daysBefore: number | null | undefined,
    openTime: string | undefined,
  ): Date | null {
    if (daysBefore === null || daysBefore === undefined) {
      return null;
    }

    const normalizedTime = openTime?.trim() || '08:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalizedTime)) {
      throw new BadRequestException(
        'O horário de liberação do check-in deve estar no formato HH:MM.',
      );
    }

    const releaseDateISO = this.addDaysISO(classDateISO, -daysBefore);
    // Escolinha Bernard de Vôlei - Arena Shopping Tijuca (Rio de Janeiro / Brasília, UTC-3)
    const releaseDate = new Date(`${releaseDateISO}T${normalizedTime}:00-03:00`);
    const classStartDate = new Date(
      `${classDateISO}T${classStartTime}:00-03:00`,
    );

    if (Number.isNaN(releaseDate.getTime())) {
      throw new BadRequestException(
        'Data ou horário de liberação do check-in inválido.',
      );
    }

    if (
      !Number.isNaN(classStartDate.getTime()) &&
      releaseDate.getTime() > classStartDate.getTime()
    ) {
      throw new BadRequestException(
        'O horário de liberação do check-in deve ser anterior ao início da aula.',
      );
    }

    return releaseDate;
  }

  private ensureCheckinIsOpen(booking: {
    checkinOpensAt?: Date | string | null;
  }): void {
    if (!booking.checkinOpensAt) return;
    const opensAt =
      booking.checkinOpensAt instanceof Date
        ? booking.checkinOpensAt
        : new Date(booking.checkinOpensAt);
    if (Number.isNaN(opensAt.getTime())) return;

    if (Date.now() < opensAt.getTime()) {
      throw new BadRequestException(
        `Check-in ainda não liberado. As inscrições abrem automaticamente em ${this.formatBrasiliaDateTime(opensAt)}.`,
      );
    }
  }

  private getBrasiliaNowParts(referenceDate: Date = new Date()): {
    dateISO: string;
    timeHHMM: string;
  } {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(referenceDate);

    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? '';

    const rawHour = get('hour');
    const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    const minute = get('minute').padStart(2, '0');

    return {
      dateISO: `${get('year')}-${get('month')}-${get('day')}`,
      timeHHMM: `${hour}:${minute}`,
    };
  }

  private formatBrasiliaDateTime(date: Date): string {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}
