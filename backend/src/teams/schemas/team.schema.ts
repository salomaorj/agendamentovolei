import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TeamDocument = HydratedDocument<Team>;

export enum TeamCategory {
  DUPLA_MASCULINA = 'Dupla Masculina',
  DUPLA_FEMININA = 'Dupla Feminina',
  DUPLA_MISTA = 'Dupla Mista',
  QUARTETO_MISTO = 'Quarteto Misto',
  TREINO_ESCOLA = 'Treino Escola',
}

export enum TeamLevel {
  INICIANTE = 'Iniciante',
  INTERMEDIARIO = 'Intermediário',
  AVANCADO = 'Avançado',
  COMPETICAO = 'Competição',
}

@Schema({ timestamps: true, collection: 'teams' })
export class Team {
  @Prop({ required: true, trim: true, unique: true })
  name: string;

  @Prop({
    type: String,
    enum: Object.values(TeamCategory),
    default: TeamCategory.DUPLA_MISTA,
  })
  category: TeamCategory;

  @Prop({
    type: String,
    enum: Object.values(TeamLevel),
    default: TeamLevel.INTERMEDIARIO,
  })
  level: TeamLevel;

  @Prop({ required: true, trim: true })
  captainName: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ default: '', trim: true })
  email: string;

  @Prop({ type: [String], default: [] })
  players: string[];

  @Prop({ default: '#E06D3B', trim: true })
  color: string;

  @Prop({ default: true })
  active: boolean;
}

export const TeamSchema = SchemaFactory.createForClass(Team);
TeamSchema.index({ name: 1 }, { unique: true });
