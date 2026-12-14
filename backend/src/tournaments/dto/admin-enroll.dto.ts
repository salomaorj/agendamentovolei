import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsMongoId,
  ValidateNested,
} from 'class-validator';
import { TournamentPlayerSource } from '../schemas/tournament-category.schema.js';

export class AdminEnrollPlayerDto {
  @ApiProperty({ enum: TournamentPlayerSource })
  @IsEnum(TournamentPlayerSource, {
    message: 'Origem do participante inválida (use student ou guest).',
  })
  source: TournamentPlayerSource;

  @ApiProperty({ example: '65f0a1b2c3d4e5f6a7b8c9d0' })
  @IsMongoId({ message: 'ID do participante inválido.' })
  refId: string;
}

export class AdminEnrollDto {
  @ApiProperty({ type: [AdminEnrollPlayerDto] })
  @IsArray({ message: 'Informe a lista de participantes da inscrição.' })
  @ArrayMinSize(1, { message: 'Informe pelo menos 1 participante.' })
  @ArrayMaxSize(2, {
    message: 'Cada inscrição aceita no máximo 2 participantes.',
  })
  @ValidateNested({ each: true })
  @Type(() => AdminEnrollPlayerDto)
  players: AdminEnrollPlayerDto[];
}
