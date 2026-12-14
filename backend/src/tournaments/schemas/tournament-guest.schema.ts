import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';

export type TournamentGuestDocument = HydratedDocument<TournamentGuest>;

@Schema({ timestamps: true, collection: 'tournament_guests' })
export class TournamentGuest {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({
    type: String,
    enum: Object.values(StudentLevel),
    required: true,
  })
  level: StudentLevel;

  @Prop({
    type: String,
    enum: Object.values(StudentGender),
    required: true,
  })
  gender: StudentGender;
}

export const TournamentGuestSchema =
  SchemaFactory.createForClass(TournamentGuest);
TournamentGuestSchema.index({ name: 1 });
