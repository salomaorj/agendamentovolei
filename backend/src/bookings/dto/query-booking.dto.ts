import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  BookingStatus,
  ClassLevel,
  ClassType,
} from '../schemas/booking.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class QueryBookingDto {
  @ApiPropertyOptional({ example: '2026-12-02' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: 'date deve estar no formato YYYY-MM-DD.' })
  date?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: 'startDate deve estar no formato YYYY-MM-DD.' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: 'endDate deve estar no formato YYYY-MM-DD.' })
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId({ message: 'courtId inválido.' })
  courtId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId({ message: 'studentId inválido.' })
  studentId?: string;

  @ApiPropertyOptional({ enum: ClassLevel })
  @IsOptional()
  @IsEnum(ClassLevel)
  classLevel?: ClassLevel;

  @ApiPropertyOptional({ enum: ClassType })
  @IsOptional()
  @IsEnum(ClassType)
  classType?: ClassType;

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeFuture?: 'true' | 'false';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
