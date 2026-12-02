import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { TeamCategory, TeamLevel } from '../schemas/team.schema.js';

export class CreateTeamDto {
  @ApiProperty({ example: 'Dupla Areia Quente' })
  @IsString()
  @IsNotEmpty({ message: 'O nome do time é obrigatório.' })
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({
    enum: TeamCategory,
    default: TeamCategory.DUPLA_MISTA,
  })
  @IsOptional()
  @IsEnum(TeamCategory)
  category?: TeamCategory;

  @ApiPropertyOptional({
    enum: TeamLevel,
    default: TeamLevel.INTERMEDIARIO,
  })
  @IsOptional()
  @IsEnum(TeamLevel)
  level?: TeamLevel;

  @ApiProperty({ example: 'Lucas Andrade' })
  @IsString()
  @IsNotEmpty({ message: 'O nome do responsável/capitão é obrigatório.' })
  @MaxLength(80)
  captainName: string;

  @ApiProperty({ example: '(11) 98765-4321' })
  @IsString()
  @IsNotEmpty({ message: 'O telefone de contato é obrigatório.' })
  @MaxLength(30)
  phone: string;

  @ApiPropertyOptional({ example: 'lucas@areiaquente.com.br' })
  @IsOptional()
  @ValidateIf((o: CreateTeamDto) => Boolean(o.email && o.email.trim().length > 0))
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(120)
  email?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Lucas Andrade', 'Marina Costa'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  players?: string[];

  @ApiPropertyOptional({ example: '#E06D3B' })
  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'A cor deve estar no formato hexadecimal (#RRGGBB).',
  })
  color?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
