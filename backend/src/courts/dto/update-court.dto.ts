import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CourtStatus } from '../schemas/court.schema.js';

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateCourtDto {
  @ApiPropertyOptional({ example: 'Quadra 1 — Sol Nascente' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({
    example: 'Quadra principal com areia fina oficial e iluminação LED de alta potência.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ example: 'Areia Fina Oficial FIVB' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  surface?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  hasLighting?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isCovered?: boolean;

  @ApiPropertyOptional({ example: '06:00' })
  @IsOptional()
  @Matches(TIME_REGEX, { message: 'openTime deve estar no formato HH:mm' })
  openTime?: string;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @Matches(TIME_REGEX, { message: 'closeTime deve estar no formato HH:mm' })
  closeTime?: string;

  @ApiPropertyOptional({ enum: CourtStatus, example: CourtStatus.AVAILABLE })
  @IsOptional()
  @IsEnum(CourtStatus)
  status?: CourtStatus;

  @ApiPropertyOptional({ example: 'Nivelamento e peneiramento de areia' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  maintenanceNote?: string;
}
