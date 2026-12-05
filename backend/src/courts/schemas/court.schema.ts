import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CourtDocument = HydratedDocument<Court>;

export enum CourtStatus {
  AVAILABLE = 'available',
  MAINTENANCE = 'maintenance',
}

@Schema({ timestamps: true, collection: 'courts' })
export class Court {
  @Prop({ required: true, unique: true, min: 1, max: 2 })
  number: number;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  description: string;

  @Prop({ required: true, default: 'Areia Fina Oficial FIVB' })
  surface: string;

  @Prop({ default: true })
  hasLighting: boolean;

  @Prop({ default: false })
  isCovered: boolean;

  @Prop({ required: true, default: '06:00' })
  openTime: string;

  @Prop({ required: true, default: '22:00' })
  closeTime: string;

  @Prop({
    type: String,
    enum: Object.values(CourtStatus),
    default: CourtStatus.AVAILABLE,
  })
  status: CourtStatus;

  @Prop({ default: '', trim: true })
  maintenanceNote: string;

  @Prop({ type: Number, default: 0, index: true })
  displayOrder: number;
}

export const CourtSchema = SchemaFactory.createForClass(Court);
