import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  CourtRental,
  CourtRentalDocument,
  RentalStatus,
} from './schemas/rental.schema.js';
import {
  Court,
  CourtDocument,
  CourtStatus,
} from '../courts/schemas/court.schema.js';
import {
  Student,
  StudentDocument,
} from '../students/schemas/student.schema.js';
import { CreateRentalDto } from './dto/create-rental.dto.js';
import { UpdateRentalDto } from './dto/update-rental.dto.js';
import { QueryRentalDto } from './dto/query-rental.dto.js';

export type RentalVisibility = 'public' | 'student' | 'staff';

const STUDENT_STAFF_FIELDS = '_id name phone email level active';
const STUDENT_SELF_FIELDS = '_id name level active';

@Injectable()
export class RentalsService {
  constructor(
    @InjectModel(CourtRental.name)
    private readonly rentalModel: Model<CourtRentalDocument>,
    @InjectModel(Court.name)
    private readonly courtModel: Model<CourtDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
  ) {}

  async create(dto: CreateRentalDto) {
    const court = await this.courtModel.findById(dto.courtId).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }

    const price = this.normalizePrice(dto.price);
    const endTime = dto.endTime ?? this.addOneHour(dto.startTime);
    const status =
      dto.status === RentalStatus.CANCELLED
        ? RentalStatus.CANCELLED
        : RentalStatus.AVAILABLE;
    const cancellationReason =
      status === RentalStatus.CANCELLED
        ? (dto.cancellationReason?.trim() ?? '')
        : '';
    const notes = dto.notes?.trim() ?? '';

    const repeatDays = Array.from(new Set(dto.repeatDaysOfWeek ?? [])).sort(
      (a, b) => a - b,
    );

    // Single rental slot
    if (repeatDays.length === 0) {
      if (status !== RentalStatus.CANCELLED) {
        this.validateCourtAvailabilityAndTime(court, dto.startTime, endTime);
        await this.ensureNoRentalConflict({
          courtId: court._id,
          date: dto.date,
          startTime: dto.startTime,
          endTime,
        });
      }

      const created = new this.rentalModel({
        court: court._id,
        date: dto.date,
        startTime: dto.startTime,
        endTime,
        price,
        status,
        reservedByStudent: null,
        reservedAt: null,
        cancellationReason,
        notes,
        recurrenceGroupId: '',
        recurrenceDaysOfWeek: [],
        recurrenceEndDate: '',
      });

      const saved = await created.save();
      return this.findOne(saved._id.toString(), 'staff');
    }

    // Recurring rental slots across selected weekdays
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

    if (status !== RentalStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, dto.startTime, endTime);
    }

    const conflictDateSet = new Set<string>();
    if (status !== RentalStatus.CANCELLED) {
      const existingConflicts = await this.rentalModel
        .find({
          court: court._id,
          date: { $in: candidateDates },
          status: { $ne: RentalStatus.CANCELLED },
          startTime: { $lt: endTime },
          endTime: { $gt: dto.startTime },
        })
        .select('date')
        .exec();

      for (const conflict of existingConflicts) {
        conflictDateSet.add(conflict.date);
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
        `Todos os horários selecionados (${dto.startTime}–${endTime} na ${court.name}) já possuem aluguel cadastrado no período informado.`,
      );
    }

    const recurrenceGroupId = new Types.ObjectId().toString();
    const docsToInsert = datesToCreate.map((date) => ({
      court: court._id,
      date,
      startTime: dto.startTime,
      endTime,
      price,
      status,
      reservedByStudent: null,
      reservedAt: null,
      cancellationReason,
      notes,
      recurrenceGroupId,
      recurrenceDaysOfWeek: repeatDays,
      recurrenceEndDate,
    }));

    const inserted = await this.rentalModel.insertMany(docsToInsert);
    const firstSerialized = await this.findOne(
      inserted[0]._id.toString(),
      'staff',
    );

    return {
      ...firstSerialized,
      createdCount: inserted.length,
      skippedCount: skippedDates.length,
      skippedDates,
    };
  }

  async findAll(
    query: QueryRentalDto,
    visibility: RentalVisibility = 'public',
    currentStudentId: string | null = null,
  ) {
    const filter: Record<string, unknown> = {};

    if (query.date) {
      filter.date = query.date;
    } else if (query.startDate || query.endDate) {
      const dateFilter: Record<string, string> = {};
      if (query.startDate) dateFilter.$gte = query.startDate;
      if (query.endDate) dateFilter.$lte = query.endDate;
      filter.date = dateFilter;
    }

    if (query.courtId) {
      filter.court = new Types.ObjectId(query.courtId);
    }
    if (query.status) {
      filter.status = query.status;
    }

    let dbQuery = this.rentalModel
      .find(filter)
      .populate('court')
      .sort({ date: 1, startTime: 1 });

    if (visibility !== 'public') {
      dbQuery = dbQuery.populate(this.getStudentPopulateOption(visibility));
    }

    const docs = await dbQuery.exec();
    return docs.map((doc) =>
      this.serializeRentalForVisibility(doc, visibility, currentStudentId),
    );
  }

  async findOne(
    id: string,
    visibility: RentalVisibility = 'public',
    currentStudentId: string | null = null,
  ) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do aluguel inválido.');
    }

    let dbQuery = this.rentalModel.findById(id).populate('court');
    if (visibility !== 'public') {
      dbQuery = dbQuery.populate(this.getStudentPopulateOption(visibility));
    }

    const doc = await dbQuery.exec();
    if (!doc) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }

    return this.serializeRentalForVisibility(doc, visibility, currentStudentId);
  }

  async findStudentRentals(studentId: string) {
    if (!isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluno inválido.');
    }

    const docs = await this.rentalModel
      .find({
        reservedByStudent: new Types.ObjectId(studentId),
        status: RentalStatus.RESERVED,
      })
      .populate('court')
      .populate(this.getStudentPopulateOption('student'))
      .sort({ date: 1, startTime: 1 })
      .exec();

    return docs.map((doc) =>
      this.serializeRentalForVisibility(doc, 'student', studentId),
    );
  }

  async getDailySchedule(
    date: string,
    visibility: RentalVisibility = 'public',
    currentStudentId: string | null = null,
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('A data deve estar no formato YYYY-MM-DD.');
    }

    let rentalsQuery = this.rentalModel
      .find({ date })
      .populate('court')
      .sort({ startTime: 1, updatedAt: -1 });

    if (visibility !== 'public') {
      rentalsQuery = rentalsQuery.populate(
        this.getStudentPopulateOption(visibility),
      );
    }

    const [courts, allRentals] = await Promise.all([
      this.courtModel.find().sort({ displayOrder: 1, number: 1 }).exec(),
      rentalsQuery.exec(),
    ]);

    const courtsWithRentals = courts.map((court) => {
      const courtRentals = allRentals.filter((r) => {
        const courtRef = r.court as unknown as { _id: Types.ObjectId };
        return courtRef?._id?.toString() === court._id.toString();
      });

      const activeRentals = courtRentals.filter(
        (r) => r.status !== RentalStatus.CANCELLED,
      );
      const availableCount = activeRentals.filter(
        (r) => r.status === RentalStatus.AVAILABLE,
      ).length;
      const reservedRentals = activeRentals.filter(
        (r) => r.status === RentalStatus.RESERVED,
      );
      const reservedRevenue = reservedRentals.reduce(
        (sum, r) => sum + (Number(r.price) || 0),
        0,
      );

      const serialized = courtRentals.map((r) =>
        this.serializeRentalForVisibility(r, visibility, currentStudentId),
      );

      return {
        court,
        rentals: serialized,
        availableCount,
        reservedCount: reservedRentals.length,
        activeRentalsCount: activeRentals.length,
        reservedRevenue: Math.round(reservedRevenue * 100) / 100,
      };
    });

    const totalRentals = courtsWithRentals.reduce(
      (sum, c) => sum + c.activeRentalsCount,
      0,
    );
    const totalAvailable = courtsWithRentals.reduce(
      (sum, c) => sum + c.availableCount,
      0,
    );
    const totalReserved = courtsWithRentals.reduce(
      (sum, c) => sum + c.reservedCount,
      0,
    );
    const totalReservedRevenue =
      Math.round(
        courtsWithRentals.reduce((sum, c) => sum + c.reservedRevenue, 0) * 100,
      ) / 100;

    return {
      date,
      courts: courtsWithRentals,
      totalRentals,
      totalAvailable,
      totalReserved,
      totalReservedRevenue,
    };
  }

  async update(id: string, dto: UpdateRentalDto) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do aluguel inválido.');
    }

    const existing = await this.rentalModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }

    const nextCourtId = dto.courtId ?? existing.court.toString();
    const court = await this.courtModel.findById(nextCourtId).exec();
    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }

    const nextDate = dto.date ?? existing.date;
    const nextStartTime = dto.startTime ?? existing.startTime;
    const nextEndTime = dto.endTime ?? existing.endTime;
    const nextPrice =
      dto.price !== undefined
        ? this.normalizePrice(dto.price)
        : existing.price;

    let nextStatus = dto.status ?? existing.status;
    let nextReservedBy = existing.reservedByStudent ?? null;
    let nextReservedAt = existing.reservedAt ?? null;

    if (dto.releaseReservation || nextStatus === RentalStatus.AVAILABLE) {
      nextStatus = RentalStatus.AVAILABLE;
      nextReservedBy = null;
      nextReservedAt = null;
    } else if (nextStatus === RentalStatus.RESERVED && !nextReservedBy) {
      throw new BadRequestException(
        'Não é possível definir como reservado sem um aluno vinculado. Deixe como disponível para que um aluno faça a reserva.',
      );
    }

    const nextCancellationReason =
      nextStatus === RentalStatus.CANCELLED
        ? (dto.cancellationReason?.trim() ?? existing.cancellationReason ?? '')
        : '';

    const nextNotes =
      dto.notes !== undefined ? dto.notes.trim() : existing.notes ?? '';

    if (nextStatus !== RentalStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, nextStartTime, nextEndTime);
      await this.ensureNoRentalConflict({
        courtId: court._id,
        date: nextDate,
        startTime: nextStartTime,
        endTime: nextEndTime,
        excludeRentalId: existing._id,
      });
    }

    existing.court = court._id;
    existing.date = nextDate;
    existing.startTime = nextStartTime;
    existing.endTime = nextEndTime;
    existing.price = nextPrice;
    existing.status = nextStatus;
    existing.reservedByStudent = nextReservedBy;
    existing.reservedAt = nextReservedAt;
    existing.cancellationReason = nextCancellationReason;
    existing.notes = nextNotes;

    await existing.save();

    if (dto.applyToFutureSeries && existing.recurrenceGroupId) {
      await this.rentalModel
        .updateMany(
          {
            recurrenceGroupId: existing.recurrenceGroupId,
            date: { $gt: existing.date },
            status: { $ne: RentalStatus.CANCELLED },
          },
          {
            $set: {
              price: nextPrice,
              notes: nextNotes,
            },
          },
        )
        .exec();
    }

    return this.findOne(id, 'staff');
  }

  async updateRecurrenceEndDate(id: string, repeatEndDate: string) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do aluguel inválido.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(repeatEndDate)) {
      throw new BadRequestException(
        'A data de término deve estar no formato YYYY-MM-DD.',
      );
    }

    const existing = await this.rentalModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }
    if (!existing.recurrenceGroupId) {
      throw new BadRequestException(
        'Este horário de aluguel não faz parte de uma série recorrente.',
      );
    }

    const groupId = existing.recurrenceGroupId;
    const series = await this.rentalModel
      .find({ recurrenceGroupId: groupId })
      .sort({ date: 1 })
      .exec();

    if (series.length === 0) {
      throw new NotFoundException('Série recorrente não encontrada.');
    }

    const firstDate = series[0].date;
    const lastDate = series[series.length - 1].date;

    if (repeatEndDate < firstDate) {
      throw new BadRequestException(
        `A data de término não pode ser anterior ao início da série (${firstDate}).`,
      );
    }

    const spanDays = this.diffDaysISO(firstDate, repeatEndDate);
    if (spanDays > 730) {
      throw new BadRequestException(
        'A repetição pode cobrir no máximo 2 anos (730 dias) por vez.',
      );
    }

    let removedCount = 0;
    let addedCount = 0;

    // Remove occurrences strictly after the new end date
    const toRemove = series.filter((item) => item.date > repeatEndDate);
    if (toRemove.length > 0) {
      const idsToDelete = toRemove.map((item) => item._id);
      const delRes = await this.rentalModel
        .deleteMany({ _id: { $in: idsToDelete } })
        .exec();
      removedCount = delRes.deletedCount ?? idsToDelete.length;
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
        const conflicts = await this.rentalModel
          .find({
            court: existing.court,
            date: { $in: extraDates },
            status: { $ne: RentalStatus.CANCELLED },
            startTime: { $lt: existing.endTime },
            endTime: { $gt: existing.startTime },
          })
          .select('date')
          .exec();

        const conflictDates = new Set(conflicts.map((c) => c.date));
        const datesToInsert = extraDates.filter((d) => !conflictDates.has(d));

        if (datesToInsert.length > 0) {
          const docs = datesToInsert.map((date) => ({
            court: existing.court,
            date,
            startTime: existing.startTime,
            endTime: existing.endTime,
            price: existing.price,
            status: RentalStatus.AVAILABLE,
            reservedByStudent: null,
            reservedAt: null,
            cancellationReason: '',
            notes: existing.notes ?? '',
            recurrenceGroupId: groupId,
            recurrenceDaysOfWeek: repeatDays,
            recurrenceEndDate: repeatEndDate,
          }));
          await this.rentalModel.insertMany(docs);
          addedCount = docs.length;
        }
      }
    }

    await this.rentalModel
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

  async reserve(rentalId: string, studentId: string) {
    if (!isValidObjectId(rentalId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluguel ou do aluno inválido.');
    }

    const [rental, student] = await Promise.all([
      this.rentalModel.findById(rentalId).populate('court').exec(),
      this.studentModel.findById(studentId).exec(),
    ]);

    if (!rental) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }
    if (!student || !student.active) {
      throw new BadRequestException(
        'Seu cadastro de aluno não está ativo para reservar a quadra.',
      );
    }

    const court = rental.court as unknown as Court;
    if (court?.status === CourtStatus.MAINTENANCE) {
      throw new BadRequestException(
        `A ${court.name} está em manutenção e indisponível para aluguel.`,
      );
    }

    if (rental.status === RentalStatus.CANCELLED) {
      throw new BadRequestException(
        'Este horário de aluguel foi cancelado e não pode ser reservado.',
      );
    }

    if (
      rental.status === RentalStatus.RESERVED &&
      rental.reservedByStudent?.toString() === student._id.toString()
    ) {
      throw new ConflictException('Você já reservou este horário.');
    }

    if (rental.status !== RentalStatus.AVAILABLE || rental.reservedByStudent) {
      throw new ConflictException(
        'Este horário já foi reservado por outro aluno.',
      );
    }

    // Check if the student already has an overlapping court rental reservation
    const overlappingOwnRental = await this.rentalModel
      .findOne({
        _id: { $ne: rental._id },
        reservedByStudent: student._id,
        date: rental.date,
        status: RentalStatus.RESERVED,
        startTime: { $lt: rental.endTime },
        endTime: { $gt: rental.startTime },
      })
      .populate('court')
      .exec();

    if (overlappingOwnRental) {
      const conflictCourt = overlappingOwnRental.court as unknown as Court;
      throw new ConflictException(
        `Você já possui uma reserva na ${conflictCourt?.name ?? 'quadra'} das ${overlappingOwnRental.startTime} às ${overlappingOwnRental.endTime}.`,
      );
    }

    // Atomic reservation to prevent double-booking race conditions
    const updated = await this.rentalModel
      .findOneAndUpdate(
        {
          _id: rental._id,
          status: RentalStatus.AVAILABLE,
          reservedByStudent: null,
        },
        {
          $set: {
            status: RentalStatus.RESERVED,
            reservedByStudent: student._id,
            reservedAt: new Date(),
          },
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        'Este horário acabou de ser reservado por outro aluno.',
      );
    }

    return this.findOne(rentalId, 'student', studentId);
  }

  async cancelReservation(rentalId: string, studentId: string) {
    if (!isValidObjectId(rentalId) || !isValidObjectId(studentId)) {
      throw new BadRequestException('ID do aluguel ou do aluno inválido.');
    }

    const rental = await this.rentalModel.findById(rentalId).exec();
    if (!rental) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }

    if (rental.status !== RentalStatus.RESERVED || !rental.reservedByStudent) {
      throw new BadRequestException('Este horário não possui reserva ativa.');
    }

    if (rental.reservedByStudent.toString() !== studentId) {
      throw new ForbiddenException(
        'Você só pode cancelar a sua própria reserva.',
      );
    }

    await this.rentalModel
      .updateOne(
        { _id: rental._id, reservedByStudent: new Types.ObjectId(studentId) },
        {
          $set: {
            status: RentalStatus.AVAILABLE,
            reservedByStudent: null,
            reservedAt: null,
          },
        },
      )
      .exec();

    return this.findOne(rentalId, 'student', studentId);
  }

  async releaseReservationByStaff(rentalId: string) {
    if (!isValidObjectId(rentalId)) {
      throw new BadRequestException('ID do aluguel inválido.');
    }

    const rental = await this.rentalModel.findById(rentalId).exec();
    if (!rental) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }

    if (rental.status === RentalStatus.CANCELLED) {
      throw new BadRequestException(
        'Não é possível liberar um horário cancelado. Altere o status para Disponível.',
      );
    }

    await this.rentalModel
      .updateOne(
        { _id: rental._id },
        {
          $set: {
            status: RentalStatus.AVAILABLE,
            reservedByStudent: null,
            reservedAt: null,
          },
        },
      )
      .exec();

    return this.findOne(rentalId, 'staff');
  }

  async remove(
    id: string,
    scope: 'single' | 'future' = 'single',
  ): Promise<{ deleted: boolean; id: string; deletedCount: number }> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do aluguel inválido.');
    }

    const existing = await this.rentalModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Horário de aluguel não encontrado.');
    }

    if (scope === 'future' && existing.recurrenceGroupId) {
      const { dateISO: todayBrasilia, timeHHMM: nowTimeBrasilia } =
        this.getBrasiliaNowParts();

      const delRes = await this.rentalModel
        .deleteMany({
          recurrenceGroupId: existing.recurrenceGroupId,
          $or: [
            { date: { $gt: todayBrasilia } },
            { date: todayBrasilia, startTime: { $gt: nowTimeBrasilia } },
          ],
        })
        .exec();

      const latestRemaining = await this.rentalModel
        .findOne({ recurrenceGroupId: existing.recurrenceGroupId })
        .sort({ date: -1 })
        .select('date')
        .exec();

      const newEndDate =
        latestRemaining?.date ?? this.addDaysISO(todayBrasilia, -1);
      await this.rentalModel
        .updateMany(
          { recurrenceGroupId: existing.recurrenceGroupId },
          { $set: { recurrenceEndDate: newEndDate } },
        )
        .exec();

      return {
        deleted: true,
        id,
        deletedCount: delRes.deletedCount ?? 0,
      };
    }

    await this.rentalModel.deleteOne({ _id: existing._id }).exec();
    return { deleted: true, id, deletedCount: 1 };
  }

  private serializeRentalForVisibility(
    doc: CourtRentalDocument | Record<string, unknown>,
    visibility: RentalVisibility,
    currentStudentId: string | null,
  ): Record<string, unknown> {
    const obj =
      typeof (doc as CourtRentalDocument).toObject === 'function'
        ? ((doc as CourtRentalDocument).toObject() as unknown as Record<
            string,
            unknown
          >)
        : (Object.assign({}, doc) as Record<string, unknown>);

    const rawRenter = obj.reservedByStudent as
      | { _id?: Types.ObjectId | string }
      | Types.ObjectId
      | string
      | null
      | undefined;

    let renterId: string | null = null;
    if (rawRenter) {
      if (typeof rawRenter === 'string') {
        renterId = rawRenter;
      } else if (rawRenter instanceof Types.ObjectId) {
        renterId = rawRenter.toString();
      } else if (rawRenter._id) {
        renterId = rawRenter._id.toString();
      }
    }

    const isMine = Boolean(
      currentStudentId && renterId && renterId === currentStudentId,
    );

    const base: Record<string, unknown> = {
      ...obj,
      price: Number(obj.price) || 0,
      isMine,
    };

    if (visibility === 'staff') {
      return base;
    }

    if (visibility === 'student' && isMine) {
      return base;
    }

    // Hide other students' personal data from public visitors and other students
    base.reservedByStudent = null;
    base.reservedAt = null;
    return base;
  }

  private normalizePrice(value: number): number {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) {
      throw new BadRequestException(
        'Informe um valor válido (em reais) para o aluguel.',
      );
    }
    return Math.round(num * 100) / 100;
  }

  private validateCourtAvailabilityAndTime(
    court: CourtDocument,
    startTime: string,
    endTime: string,
  ): void {
    if (court.status === CourtStatus.MAINTENANCE) {
      throw new BadRequestException(
        `A ${court.name} está em manutenção e indisponível para aluguel.`,
      );
    }

    const startMinutes = this.timeToMinutes(startTime);
    const endMinutes = this.timeToMinutes(endTime);
    const openMinutes = this.timeToMinutes(court.openTime);
    const closeMinutes = this.timeToMinutes(court.closeTime);

    if (endMinutes <= startMinutes) {
      throw new BadRequestException(
        'O horário final do aluguel deve ser posterior ao horário inicial.',
      );
    }

    if (endMinutes - startMinutes < 15) {
      throw new BadRequestException(
        'O aluguel deve ter duração mínima de 15 minutos.',
      );
    }

    if (startMinutes < openMinutes || endMinutes > closeMinutes) {
      throw new BadRequestException(
        `A ${court.name} funciona das ${court.openTime} às ${court.closeTime}.`,
      );
    }
  }

  private async ensureNoRentalConflict(params: {
    courtId: Types.ObjectId;
    date: string;
    startTime: string;
    endTime: string;
    excludeRentalId?: Types.ObjectId;
  }): Promise<void> {
    const filter: Record<string, unknown> = {
      court: params.courtId,
      date: params.date,
      status: { $ne: RentalStatus.CANCELLED },
      startTime: { $lt: params.endTime },
      endTime: { $gt: params.startTime },
    };

    if (params.excludeRentalId) {
      filter._id = { $ne: params.excludeRentalId };
    }

    const conflict = await this.rentalModel
      .findOne(filter)
      .populate('court')
      .exec();

    if (conflict) {
      const conflictCourt = conflict.court as unknown as Court;
      throw new ConflictException(
        `Já existe um horário de aluguel cadastrado na ${conflictCourt?.name ?? 'quadra'} das ${conflict.startTime} às ${conflict.endTime}.`,
      );
    }
  }

  private getStudentPopulateOption(visibility: RentalVisibility) {
    return visibility === 'staff'
      ? { path: 'reservedByStudent', select: STUDENT_STAFF_FIELDS }
      : { path: 'reservedByStudent', select: STUDENT_SELF_FIELDS };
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
}
