import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export interface StudentParqQuestions {
  heartOrBloodPressureIssue: boolean;
  chestPainDuringActivity: boolean;
  chestPainLastMonth: boolean;
  boneOrJointIssue: boolean;
  dizzinessOrLossOfConsciousness: boolean;
  continuousMedication: boolean;
  continuousMedicalTreatment: boolean;
  heartOrPressureTreatment: boolean;
  surgeryAffectingActivity: boolean;
  otherMedicalReason: boolean;
}

export function computeParqHasMedicalRisk(
  questions: StudentParqQuestions,
): boolean {
  return (
    questions.heartOrBloodPressureIssue ||
    questions.chestPainDuringActivity ||
    questions.chestPainLastMonth ||
    questions.boneOrJointIssue ||
    questions.dizzinessOrLossOfConsciousness ||
    questions.continuousMedication ||
    questions.continuousMedicalTreatment ||
    questions.heartOrPressureTreatment ||
    questions.surgeryAffectingActivity ||
    questions.otherMedicalReason
  );
}

@Schema({ _id: false })
export class StudentParq {
  @Prop({ required: true, trim: true })
  fullName: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ required: true, trim: true })
  cpf: string;

  @Prop({ required: true, trim: true })
  birthDate: string; // YYYY-MM-DD

  @Prop({ required: true, type: Boolean })
  isMinor: boolean;

  @Prop({ required: true, trim: true })
  emergencyContactName: string;

  @Prop({ required: true, trim: true })
  emergencyContactPhone: string;

  @Prop({ required: true, type: Boolean })
  imageUseAuthorized: boolean;

  @Prop({ required: true, type: Boolean })
  heartOrBloodPressureIssue: boolean;

  @Prop({ required: true, type: Boolean })
  chestPainDuringActivity: boolean;

  @Prop({ required: true, type: Boolean })
  chestPainLastMonth: boolean;

  @Prop({ required: true, type: Boolean })
  boneOrJointIssue: boolean;

  @Prop({ required: true, type: Boolean })
  dizzinessOrLossOfConsciousness: boolean;

  @Prop({ required: true, type: Boolean })
  continuousMedication: boolean;

  @Prop({ required: true, type: Boolean })
  continuousMedicalTreatment: boolean;

  @Prop({ required: true, type: Boolean })
  heartOrPressureTreatment: boolean;

  @Prop({ required: true, type: Boolean })
  surgeryAffectingActivity: boolean;

  @Prop({ required: true, type: Boolean })
  otherMedicalReason: boolean;

  @Prop({ required: true, type: Boolean })
  declarationAccepted: boolean;

  @Prop({ required: true, type: Boolean, default: false })
  hasMedicalRisk: boolean;

  @Prop({ required: true, type: Date, default: () => new Date() })
  submittedAt: Date;
}

export const StudentParqSchema = SchemaFactory.createForClass(StudentParq);
