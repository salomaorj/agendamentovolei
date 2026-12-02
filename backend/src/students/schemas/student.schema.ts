import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type StudentDocument = HydratedDocument<Student>;

export enum StudentLevel {
  INICIANTE = 'Iniciante',
  INICIANTE_PLUS = 'Iniciante Plus',
  INTERMEDIARIO = 'Intermediário',
  INTERMEDIARIO_PLUS = 'Intermediário Plus',
  AVANCADO = 'Avançado',
}

@Schema({ timestamps: true, collection: 'students' })
export class Student {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ default: '', trim: true })
  email: string;

  @Prop({
    type: String,
    enum: Object.values(StudentLevel),
    default: StudentLevel.INICIANTE,
  })
  level: StudentLevel;

  @Prop({ default: '', trim: true })
  notes: string;

  @Prop({ default: true })
  active: boolean;
}

export const StudentSchema = SchemaFactory.createForClass(Student);
StudentSchema.index({ name: 1 });
StudentSchema.index({ active: 1, name: 1 });
