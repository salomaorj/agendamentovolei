import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { StudentParq, StudentParqSchema } from './student-parq.schema.js';

export type StudentDocument = HydratedDocument<Student>;

export enum StudentLevel {
  INICIANTE = 'Iniciante',
  INICIANTE_PLUS = 'Iniciante Plus',
  INTERMEDIARIO = 'Intermediário',
  INTERMEDIARIO_PLUS = 'Intermediário Plus',
  AVANCADO = 'Avançado',
}

export enum StudentGender {
  MASCULINO = 'Masculino',
  FEMININO = 'Feminino',
}

export interface StudentWhatsAppNotificationPreferences {
  waitlistPromoted: boolean;
  coachChanged: boolean;
  classCancelled: boolean;
  checkinOpened: boolean;
  enrollmentChanged: boolean;
}

export const DEFAULT_STUDENT_WHATSAPP_NOTIFICATIONS: StudentWhatsAppNotificationPreferences =
  {
    waitlistPromoted: true,
    coachChanged: true,
    classCancelled: true,
    checkinOpened: true,
    enrollmentChanged: true,
  };

export function resolveWhatsAppNotifications(
  prefs?: Partial<StudentWhatsAppNotificationPreferences> | null,
): StudentWhatsAppNotificationPreferences {
  return {
    waitlistPromoted: prefs?.waitlistPromoted ?? true,
    coachChanged: prefs?.coachChanged ?? true,
    classCancelled: prefs?.classCancelled ?? true,
    checkinOpened: prefs?.checkinOpened ?? true,
    enrollmentChanged: prefs?.enrollmentChanged ?? true,
  };
}

@Schema({ _id: false })
export class StudentWhatsAppNotifications {
  @Prop({ default: true })
  waitlistPromoted: boolean;

  @Prop({ default: true })
  coachChanged: boolean;

  @Prop({ default: true })
  classCancelled: boolean;

  @Prop({ default: true })
  checkinOpened: boolean;

  @Prop({ default: true })
  enrollmentChanged: boolean;
}

export const StudentWhatsAppNotificationsSchema = SchemaFactory.createForClass(
  StudentWhatsAppNotifications,
);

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

  @Prop({
    type: String,
    enum: [...Object.values(StudentGender), null],
    default: null,
  })
  gender: StudentGender | null;

  @Prop({ default: '', trim: true })
  notes: string;

  @Prop({ default: true })
  active: boolean;

  @Prop({
    type: StudentWhatsAppNotificationsSchema,
    default: () => ({ ...DEFAULT_STUDENT_WHATSAPP_NOTIFICATIONS }),
  })
  whatsappNotifications: StudentWhatsAppNotifications;

  @Prop({
    type: StudentParqSchema,
    default: null,
  })
  parq: StudentParq | null;

  @Prop({
    type: [StudentParqSchema],
    default: [],
  })
  parqHistory: StudentParq[];
}

export const StudentSchema = SchemaFactory.createForClass(Student);
StudentSchema.index({ name: 1 });
StudentSchema.index({ active: 1, name: 1 });
StudentSchema.index({ active: 1, level: 1 });
