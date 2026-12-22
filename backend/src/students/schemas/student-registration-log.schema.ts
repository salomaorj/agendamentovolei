import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  Student,
  StudentGender,
  StudentLevel,
} from './student.schema.js';

export type StudentRegistrationLogDocument =
  HydratedDocument<StudentRegistrationLog>;

export enum StudentRegistrationSource {
  SITE_EMAIL = 'site_email',
  SITE_GOOGLE = 'site_google',
  ADMIN = 'admin',
}

@Schema({ timestamps: true, collection: 'student_registration_logs' })
export class StudentRegistrationLog {
  @Prop({ type: Types.ObjectId, ref: Student.name, default: null, index: true })
  studentId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  userId: Types.ObjectId | null;

  @Prop({ required: true, trim: true })
  studentName: string;

  @Prop({ default: '', lowercase: true, trim: true, index: true })
  email: string;

  @Prop({ default: '', trim: true })
  phone: string;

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

  @Prop({
    type: String,
    enum: Object.values(StudentRegistrationSource),
    required: true,
    index: true,
  })
  source: StudentRegistrationSource;

  @Prop({ type: Date, default: () => new Date(), required: true, index: true })
  registeredAt: Date;
}

export const StudentRegistrationLogSchema = SchemaFactory.createForClass(
  StudentRegistrationLog,
);
StudentRegistrationLogSchema.index({ registeredAt: -1 });
