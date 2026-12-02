import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Court } from '../../courts/schemas/court.schema.js';
import { Team } from '../../teams/schemas/team.schema.js';

export type BookingDocument = HydratedDocument<Booking>;

export enum BookingStatus {
  CONFIRMED = 'confirmed',
  PENDING = 'pending',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum BookingType {
  TREINO_LIVRE = 'Treino Livre',
  AULA_PROFESSOR = 'Aula com Professor',
  JOGO_AMISTOSO = 'Jogo Amistoso',
  TORNEIO_INTERNO = 'Torneio Interno',
}

@Schema({ timestamps: true, collection: 'bookings' })
export class Booking {
  @Prop({ type: Types.ObjectId, ref: Court.name, required: true, index: true })
  court: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Team.name, required: true, index: true })
  team: Types.ObjectId;

  @Prop({ required: true, index: true })
  date: string; // YYYY-MM-DD

  @Prop({ required: true })
  startTime: string; // HH:mm

  @Prop({ required: true })
  endTime: string; // HH:mm

  @Prop({
    type: String,
    enum: Object.values(BookingType),
    default: BookingType.TREINO_LIVRE,
  })
  bookingType: BookingType;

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
  notes: string;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ court: 1, date: 1, status: 1 });
BookingSchema.index({ team: 1, date: 1, status: 1 });
