import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Court } from '../../courts/schemas/court.schema.js';
import { Student } from '../../students/schemas/student.schema.js';

export type CourtRentalDocument = HydratedDocument<CourtRental>;

export enum RentalStatus {
  AVAILABLE = 'available',
  RESERVED = 'reserved',
  CANCELLED = 'cancelled',
}

@Schema({ timestamps: true, collection: 'rentals' })
export class CourtRental {
  @Prop({ type: Types.ObjectId, ref: Court.name, required: true, index: true })
  court: Types.ObjectId;

  @Prop({ required: true, index: true })
  date: string; // YYYY-MM-DD

  @Prop({ required: true })
  startTime: string; // HH:MM

  @Prop({ required: true })
  endTime: string; // HH:MM

  @Prop({ type: Number, required: true, min: 0 })
  price: number; // Valor em reais (BRL)

  @Prop({
    type: String,
    enum: Object.values(RentalStatus),
    default: RentalStatus.AVAILABLE,
    index: true,
  })
  status: RentalStatus;

  @Prop({
    type: Types.ObjectId,
    ref: Student.name,
    default: null,
    index: true,
  })
  reservedByStudent: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  reservedAt: Date | null;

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
}

export const CourtRentalSchema = SchemaFactory.createForClass(CourtRental);
CourtRentalSchema.index({ court: 1, date: 1, status: 1 });
CourtRentalSchema.index({ reservedByStudent: 1, date: 1, status: 1 });
CourtRentalSchema.index({ recurrenceGroupId: 1, date: 1 });
