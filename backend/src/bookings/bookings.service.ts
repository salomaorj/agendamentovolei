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
} from './schemas/booking.schema.js';
import {
  Court,
  CourtDocument,
  CourtStatus,
} from '../courts/schemas/court.schema.js';
import { Team, TeamDocument } from '../teams/schemas/team.schema.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';

@Injectable()
export class BookingsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(Court.name)
    private readonly courtModel: Model<CourtDocument>,
    @InjectModel(Team.name)
    private readonly teamModel: Model<TeamDocument>,
  ) {}

  async create(dto: CreateBookingDto): Promise<BookingDocument> {
    const [court, team] = await Promise.all([
      this.courtModel.findById(dto.courtId).exec(),
      this.teamModel.findById(dto.teamId).exec(),
    ]);

    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }
    if (!team) {
      throw new NotFoundException('Time não encontrado.');
    }
    if (!team.active) {
      throw new BadRequestException(
        `O time "${team.name}" está inativo e não pode realizar agendamentos.`,
      );
    }

    const status = dto.status ?? BookingStatus.CONFIRMED;
    if (status !== BookingStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, dto.startTime, dto.endTime);
      await this.ensureNoConflicts({
        courtId: court._id,
        teamId: team._id,
        date: dto.date,
        startTime: dto.startTime,
        endTime: dto.endTime,
      });
    }

    const created = new this.bookingModel({
      court: court._id,
      team: team._id,
      date: dto.date,
      startTime: dto.startTime,
      endTime: dto.endTime,
      bookingType: dto.bookingType,
      coachName: dto.coachName?.trim() ?? '',
      status,
      notes: dto.notes?.trim() ?? '',
    });

    const saved = await created.save();
    return this.findOne(saved._id.toString());
  }

  async findAll(queryDto: QueryBookingDto): Promise<BookingDocument[]> {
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
    if (queryDto.teamId) {
      filter.team = new Types.ObjectId(queryDto.teamId);
    }
    if (queryDto.status) {
      filter.status = queryDto.status;
    }

    return this.bookingModel
      .find(filter)
      .populate('court')
      .populate('team')
      .sort({ date: -1, startTime: 1 })
      .exec();
  }

  async findOne(id: string): Promise<BookingDocument> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do agendamento inválido.');
    }
    const booking = await this.bookingModel
      .findById(id)
      .populate('court')
      .populate('team')
      .exec();

    if (!booking) {
      throw new NotFoundException('Agendamento não encontrado.');
    }
    return booking;
  }

  async update(id: string, dto: UpdateBookingDto): Promise<BookingDocument> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do agendamento inválido.');
    }
    const existing = await this.bookingModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Agendamento não encontrado.');
    }

    const courtId = dto.courtId ?? existing.court.toString();
    const teamId = dto.teamId ?? existing.team.toString();
    const date = dto.date ?? existing.date;
    const startTime = dto.startTime ?? existing.startTime;
    const endTime = dto.endTime ?? existing.endTime;
    const status = dto.status ?? existing.status;

    const [court, team] = await Promise.all([
      this.courtModel.findById(courtId).exec(),
      this.teamModel.findById(teamId).exec(),
    ]);

    if (!court) {
      throw new NotFoundException('Quadra não encontrada.');
    }
    if (!team) {
      throw new NotFoundException('Time não encontrado.');
    }
    if (dto.teamId && !team.active) {
      throw new BadRequestException(
        `O time "${team.name}" está inativo e não pode ser selecionado.`,
      );
    }

    if (status !== BookingStatus.CANCELLED) {
      this.validateCourtAvailabilityAndTime(court, startTime, endTime);
      await this.ensureNoConflicts({
        courtId: court._id,
        teamId: team._id,
        date,
        startTime,
        endTime,
        excludeBookingId: existing._id,
      });
    }

    existing.court = court._id;
    existing.team = team._id;
    existing.date = date;
    existing.startTime = startTime;
    existing.endTime = endTime;
    existing.status = status;
    if (dto.bookingType !== undefined) existing.bookingType = dto.bookingType;
    if (dto.coachName !== undefined) existing.coachName = dto.coachName.trim();
    if (dto.notes !== undefined) existing.notes = dto.notes.trim();

    await existing.save();
    return this.findOne(existing._id.toString());
  }

  async updateStatus(
    id: string,
    status: BookingStatus,
  ): Promise<BookingDocument> {
    return this.update(id, { status });
  }

  async remove(id: string): Promise<{ deleted: boolean; id: string }> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('ID do agendamento inválido.');
    }
    const existing = await this.bookingModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Agendamento não encontrado.');
    }
    await this.bookingModel.deleteOne({ _id: existing._id }).exec();
    return { deleted: true, id };
  }

  async getDailySchedule(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('A data deve estar no formato YYYY-MM-DD.');
    }

    const [courts, bookings] = await Promise.all([
      this.courtModel.find().sort({ number: 1 }).exec(),
      this.bookingModel
        .find({ date, status: { $ne: BookingStatus.CANCELLED } })
        .populate('court')
        .populate('team')
        .sort({ startTime: 1 })
        .exec(),
    ]);

    const courtsWithSchedule = courts.map((court) => {
      const courtBookings = bookings.filter((b) => {
        const courtRef = b.court as unknown as { _id: Types.ObjectId };
        return courtRef?._id?.toString() === court._id.toString();
      });

      const totalMinutes =
        this.timeToMinutes(court.closeTime) -
        this.timeToMinutes(court.openTime);
      const bookedMinutes = courtBookings.reduce(
        (acc, b) =>
          acc +
          (this.timeToMinutes(b.endTime) - this.timeToMinutes(b.startTime)),
        0,
      );
      const occupancyRate =
        totalMinutes > 0
          ? Math.min(100, Math.round((bookedMinutes / totalMinutes) * 100))
          : 0;

      return {
        court,
        bookings: courtBookings,
        bookedHours: Number((bookedMinutes / 60).toFixed(1)),
        totalHours: Number((totalMinutes / 60).toFixed(1)),
        occupancyRate,
      };
    });

    return {
      date,
      courts: courtsWithSchedule,
      totalBookings: bookings.length,
    };
  }

  async getStats(date?: string) {
    const targetDate = date ?? this.getTodayDateString();
    const [schedule, activeTeamsCount, totalTeamsCount, courts] =
      await Promise.all([
        this.getDailySchedule(targetDate),
        this.teamModel.countDocuments({ active: true }).exec(),
        this.teamModel.countDocuments().exec(),
        this.courtModel.find().sort({ number: 1 }).exec(),
      ]);

    const availableCourtsCount = courts.filter(
      (c) => c.status === CourtStatus.AVAILABLE,
    ).length;

    const upcomingBookings = await this.bookingModel
      .find({
        date: { $gte: targetDate },
        status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
      })
      .populate('court')
      .populate('team')
      .sort({ date: 1, startTime: 1 })
      .limit(6)
      .exec();

    return {
      date: targetDate,
      totalCourts: courts.length,
      availableCourtsCount,
      activeTeamsCount,
      totalTeamsCount,
      todayBookingsCount: schedule.totalBookings,
      courtsOccupancy: schedule.courts.map((c) => ({
        courtId: c.court._id,
        courtNumber: c.court.number,
        courtName: c.court.name,
        status: c.court.status,
        bookedHours: c.bookedHours,
        totalHours: c.totalHours,
        occupancyRate: c.occupancyRate,
        bookingsCount: c.bookings.length,
      })),
      upcomingBookings,
    };
  }

  private validateCourtAvailabilityAndTime(
    court: CourtDocument,
    startTime: string,
    endTime: string,
  ): void {
    if (court.status === CourtStatus.MAINTENANCE) {
      throw new BadRequestException(
        `A ${court.name} está em manutenção e indisponível para agendamentos.`,
      );
    }

    const startMinutes = this.timeToMinutes(startTime);
    const endMinutes = this.timeToMinutes(endTime);
    const openMinutes = this.timeToMinutes(court.openTime);
    const closeMinutes = this.timeToMinutes(court.closeTime);

    if (startMinutes >= endMinutes) {
      throw new BadRequestException(
        'O horário de término deve ser posterior ao horário de início.',
      );
    }

    const duration = endMinutes - startMinutes;
    if (duration < 30) {
      throw new BadRequestException(
        'A duração mínima de um agendamento é de 30 minutos.',
      );
    }
    if (duration > 240) {
      throw new BadRequestException(
        'A duração máxima de um agendamento é de 4 horas.',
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
    teamId: Types.ObjectId;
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
      .populate('team')
      .populate('court')
      .exec();

    if (courtConflict) {
      const conflictTeam = courtConflict.team as unknown as Team;
      const conflictCourt = courtConflict.court as unknown as Court;
      throw new ConflictException(
        `Conflito de horário na ${conflictCourt?.name ?? 'quadra'}: já existe reserva de ${conflictTeam?.name ?? 'outro time'} das ${courtConflict.startTime} às ${courtConflict.endTime}.`,
      );
    }

    const teamConflict = await this.bookingModel
      .findOne({ ...baseFilter, team: params.teamId })
      .populate('court')
      .exec();

    if (teamConflict) {
      const conflictCourt = teamConflict.court as unknown as Court;
      throw new ConflictException(
        `Este time já possui um agendamento na ${conflictCourt?.name ?? 'outra quadra'} das ${teamConflict.startTime} às ${teamConflict.endTime}.`,
      );
    }
  }

  private timeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  private getTodayDateString(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
