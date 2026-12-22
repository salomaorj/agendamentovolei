import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Court } from '../../courts/schemas/court.schema.js';
import { Student } from '../../students/schemas/student.schema.js';

export type BookingDocument = HydratedDocument<Booking>;

export const MAX_STUDENTS_PER_CLASS = 16;

export enum ClassLevel {
  INICIANTE = 'Iniciante',
  INICIANTE_PLUS = 'Iniciante Plus',
  INTERMEDIARIO = 'Intermediário',
  INTERMEDIARIO_PLUS = 'Intermediário Plus',
  AVANCADO = 'Avançado',
}

export enum ClassType {
  AULA = 'Aula',
  BATE_BOLA = 'Bate-bola',
}

export enum BookingStatus {
  CONFIRMED = 'confirmed',
  PENDING = 'pending',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

@Schema({ _id: false })
export class WaitlistEntry {
  @Prop({ type: Types.ObjectId, ref: Student.name, required: true })
  student: Types.ObjectId;

  @Prop({ type: Date, default: () => new Date(), required: true })
  joinedAt: Date;
}

export const WaitlistEntrySchema = SchemaFactory.createForClass(WaitlistEntry);

@Schema({ _id: false })
export class WithdrawalRecord {
  @Prop({ type: Types.ObjectId, ref: Student.name, required: true })
  student: Types.ObjectId;

  @Prop({ required: true, trim: true })
  studentName: string;

  @Prop({ type: Date, default: () => new Date(), required: true })
  removedAt: Date;

  @Prop({ type: String, enum: ['self', 'admin'], required: true })
  removedBy: 'self' | 'admin';

  @Prop({ default: '', trim: true })
  promotedStudentName: string;
}

export const WithdrawalRecordSchema =
  SchemaFactory.createForClass(WithdrawalRecord);

@Schema({ timestamps: true, collection: 'bookings' })
export class Booking {
  @Prop({ type: Types.ObjectId, ref: Court.name, required: true, index: true })
  court: Types.ObjectId;

  @Prop({
    type: [{ type: Types.ObjectId, ref: Student.name }],
    default: [],
  })
  students: Types.ObjectId[];

  @Prop({
    type: [{ type: Types.ObjectId, ref: Student.name }],
    default: [],
  })
  externalCheckinStudents: Types.ObjectId[];

  @Prop({
    type: [WaitlistEntrySchema],
    default: [],
  })
  waitlist: WaitlistEntry[];

  @Prop({
    type: [WithdrawalRecordSchema],
    default: [],
  })
  withdrawalHistory: WithdrawalRecord[];

  @Prop({ default: MAX_STUDENTS_PER_CLASS, min: 1, max: MAX_STUDENTS_PER_CLASS })
  maxStudents: number;

  @Prop({
    type: String,
    enum: Object.values(ClassLevel),
    default: ClassLevel.INICIANTE,
    index: true,
  })
  classLevel: ClassLevel;

  @Prop({
    type: String,
    enum: Object.values(ClassType),
    default: ClassType.AULA,
    index: true,
  })
  classType: ClassType;

  @Prop({ required: true, index: true })
  date: string; // YYYY-MM-DD

  @Prop({ required: true })
  startTime: string; // HH:00

  @Prop({ required: true })
  endTime: string; // HH:00 (sempre startTime + 1h)

  @Prop({ default: '', trim: true })
  coachName: string;

  @Prop({
    type: String,
    enum: Object.values(BookingStatus),
    default: BookingStatus.CONFIRMED,
    index: true,
  })
  status: BookingStatus;

  @Prop({ default: '', trim: true })
  cancellationReason: string;

  @Prop({ default: '', trim: true })
  notes: string;

  @Prop({ default: '', index: true })
  recurrenceGroupId: string;

  @Prop({ type: [Number], default: [] })
  recurrenceDaysOfWeek: number[];

  @Prop({ default: '' })
  recurrenceEndDate: string; // YYYY-MM-DD

  @Prop({
    type: [{ type: Types.ObjectId, ref: Student.name }],
    default: [],
  })
  preEnrolledStudents: Types.ObjectId[];

  @Prop({ type: Number, default: null })
  checkinOpenDaysBefore: number | null; // null = imediato, 0 = mesmo dia, 1 = dia anterior

  @Prop({ default: '', trim: true })
  checkinOpenTime: string; // HH:MM (horário de Brasília)

  @Prop({ type: Date, default: null, index: true })
  checkinOpensAt: Date | null;

  @Prop({ type: Date, default: null })
  checkinNotificationSentAt: Date | null;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ court: 1, date: 1, status: 1 });
BookingSchema.index({ students: 1, date: 1, status: 1 });
BookingSchema.index({ 'waitlist.student': 1, date: 1, status: 1 });
BookingSchema.index({ recurrenceGroupId: 1, date: 1 });
BookingSchema.index({ status: 1, checkinOpensAt: 1, checkinNotificationSentAt: 1 });
