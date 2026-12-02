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

export enum BookingStatus {
  CONFIRMED = 'confirmed',
  PENDING = 'pending',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

@Schema({ timestamps: true, collection: 'bookings' })
export class Booking {
  @Prop({ type: Types.ObjectId, ref: Court.name, required: true, index: true })
  court: Types.ObjectId;

  @Prop({
    type: [{ type: Types.ObjectId, ref: Student.name }],
    default: [],
  })
  students: Types.ObjectId[];

  @Prop({ default: MAX_STUDENTS_PER_CLASS, min: 1, max: MAX_STUDENTS_PER_CLASS })
  maxStudents: number;

  @Prop({
    type: String,
    enum: Object.values(ClassLevel),
    default: ClassLevel.INICIANTE,
    index: true,
  })
  classLevel: ClassLevel;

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
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ court: 1, date: 1, status: 1 });
BookingSchema.index({ students: 1, date: 1, status: 1 });
