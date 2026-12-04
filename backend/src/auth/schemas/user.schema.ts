import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Student } from '../../students/schemas/student.schema.js';

export type UserDocument = HydratedDocument<User>;

export enum UserRole {
  ADMIN = 'admin',
  COACH = 'coach',
  COORDINATOR = 'coordinator',
  STUDENT = 'student',
}

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, required: false, default: null, select: false })
  passwordHash: string | null;

  @Prop({ default: true })
  hasPassword: boolean;

  @Prop({ type: String, default: undefined, trim: true })
  googleId?: string;

  @Prop({
    type: String,
    enum: Object.values(UserRole),
    required: true,
    index: true,
  })
  role: UserRole;

  @Prop({ type: Types.ObjectId, ref: Student.name, default: null })
  student: Types.ObjectId | null;

  @Prop({ default: true })
  active: boolean;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ googleId: 1 }, { unique: true, sparse: true });
