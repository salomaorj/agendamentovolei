import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  StudentGender,
  StudentLevel,
} from '../../students/schemas/student.schema.js';

export type TournamentCategoryDocument = HydratedDocument<TournamentCategory>;

export enum TournamentFormat {
  DOUBLES_MIXED = 'doubles_mixed',
  DOUBLES_MALE = 'doubles_male',
  KING_OF_THE_BEACH = 'king_of_the_beach',
}

export enum TournamentStatus {
  REGISTRATION = 'registration',
  GROUPS = 'groups',
  KNOCKOUT = 'knockout',
  FINAL_GROUP = 'final_group',
  COMPLETED = 'completed',
}

export enum TournamentSeries {
  OURO = 'ouro',
  PRATA = 'prata',
}

export enum TournamentMatchRound {
  GROUP = 'group',
  QF = 'qf',
  SF = 'sf',
  THIRD_PLACE = 'third_place',
  FINAL = 'final',
  KOB_FINAL = 'kob_final',
}

export enum TournamentMatchStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
}

export enum TournamentPlayerSource {
  STUDENT = 'student',
  GUEST = 'guest',
}

@Schema({ _id: false })
export class TournamentPlayerRef {
  @Prop({
    type: String,
    enum: Object.values(TournamentPlayerSource),
    required: true,
  })
  source: TournamentPlayerSource;

  @Prop({ required: true, trim: true })
  refId: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({
    type: String,
    enum: Object.values(StudentGender),
    required: true,
  })
  gender: StudentGender;

  @Prop({
    type: String,
    enum: Object.values(StudentLevel),
    required: true,
  })
  level: StudentLevel;
}

export const TournamentPlayerRefSchema =
  SchemaFactory.createForClass(TournamentPlayerRef);

@Schema({ _id: false })
export class TournamentEntry {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true, trim: true })
  displayName: string;

  @Prop({ type: [TournamentPlayerRefSchema], default: [] })
  players: TournamentPlayerRef[];

  @Prop({ type: String, default: null })
  registeredByUserId: string | null;

  @Prop({ type: Date, default: () => new Date(), required: true })
  createdAt: Date;
}

export const TournamentEntrySchema =
  SchemaFactory.createForClass(TournamentEntry);

@Schema({ _id: false })
export class TournamentGroup {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  name: string;

  @Prop({ type: String, enum: ['group', 'final_group'], required: true })
  stage: 'group' | 'final_group';

  @Prop({ type: [String], default: [] })
  entryIds: string[];

  @Prop({ type: [String], default: [] })
  tieBreakOrder: string[];
}

export const TournamentGroupSchema =
  SchemaFactory.createForClass(TournamentGroup);

@Schema({ _id: false })
export class TournamentSetScore {
  @Prop({ type: Number, required: true, min: 0 })
  scoreA: number;

  @Prop({ type: Number, required: true, min: 0 })
  scoreB: number;
}

export const TournamentSetScoreSchema =
  SchemaFactory.createForClass(TournamentSetScore);

@Schema({ _id: false })
export class TournamentMatch {
  @Prop({ required: true })
  id: string;

  @Prop({
    type: String,
    enum: ['group', 'knockout', 'final_group'],
    required: true,
  })
  stage: 'group' | 'knockout' | 'final_group';

  @Prop({
    type: String,
    enum: [...Object.values(TournamentSeries), null],
    default: null,
  })
  series: TournamentSeries | null;

  @Prop({
    type: String,
    enum: Object.values(TournamentMatchRound),
    required: true,
  })
  round: TournamentMatchRound;

  @Prop({ type: String, default: null })
  groupId: string | null;

  @Prop({ type: Number, required: true })
  matchNumber: number;

  @Prop({ type: Number, default: null })
  courtNumber?: number | null;

  @Prop({ type: Number, default: null })
  scheduleSlot?: number | null;

  @Prop({ required: true })
  label: string;

  @Prop({ type: [String], default: [] })
  sideAEntryIds: string[];

  @Prop({ type: [String], default: [] })
  sideBEntryIds: string[];

  @Prop({ default: false })
  isBye: boolean;

  @Prop({ type: [TournamentSetScoreSchema], default: [] })
  sets: TournamentSetScore[];

  @Prop({
    type: String,
    enum: Object.values(TournamentMatchStatus),
    default: TournamentMatchStatus.PENDING,
  })
  status: TournamentMatchStatus;

  @Prop({ type: String, enum: ['A', 'B', null], default: null })
  winnerSide: 'A' | 'B' | null;

  @Prop({ type: String, default: null })
  nextMatchId: string | null;

  @Prop({ type: String, enum: ['A', 'B', null], default: null })
  nextMatchSlot: 'A' | 'B' | null;

  @Prop({ type: String, default: null })
  loserNextMatchId: string | null;

  @Prop({ type: String, enum: ['A', 'B', null], default: null })
  loserNextMatchSlot: 'A' | 'B' | null;
}

export const TournamentMatchSchema =
  SchemaFactory.createForClass(TournamentMatch);

@Schema({ timestamps: true, collection: 'tournament_categories' })
export class TournamentCategory {
  @Prop({ required: true, unique: true, trim: true })
  slug: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  categoryLabel: string;

  @Prop({
    type: String,
    enum: Object.values(TournamentFormat),
    required: true,
  })
  format: TournamentFormat;

  @Prop({ default: '', trim: true })
  date: string;

  @Prop({ type: Number, required: true, min: 4, max: 32 })
  maxEntries: number;

  @Prop({ type: Number, default: 18 })
  pointsToWin: number;

  @Prop({ type: Number, default: 1, min: 1, max: 5 })
  setsToWin: number;

  @Prop({ default: true })
  registrationOpen: boolean;

  @Prop({
    type: String,
    enum: Object.values(TournamentStatus),
    default: TournamentStatus.REGISTRATION,
  })
  status: TournamentStatus;

  @Prop({ type: Number, default: 1 })
  displayOrder: number;

  @Prop({ type: [TournamentEntrySchema], default: [] })
  entries: TournamentEntry[];

  @Prop({ type: [TournamentGroupSchema], default: [] })
  groups: TournamentGroup[];

  @Prop({ type: [TournamentMatchSchema], default: [] })
  matches: TournamentMatch[];
}

export const TournamentCategorySchema =
  SchemaFactory.createForClass(TournamentCategory);
TournamentCategorySchema.index({ displayOrder: 1 });
