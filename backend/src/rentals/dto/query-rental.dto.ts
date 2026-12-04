import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, Matches } from 'class-validator';
import { RentalStatus } from '../schemas/rental.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class QueryRentalDto {
  @ApiPropertyOptional({ example: '2026-12-05' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: 'date deve estar no formato YYYY-MM-DD.' })
  date?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DATE_REGEX, {
    message: 'startDate deve estar no formato YYYY-MM-DD.',
  })
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DATE_REGEX, {
    message: 'endDate deve estar no formato YYYY-MM-DD.',
  })
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId({ message: 'courtId inválido.' })
  courtId?: string;

  @ApiPropertyOptional({ enum: RentalStatus })
  @IsOptional()
  @IsEnum(RentalStatus)
  status?: RentalStatus;
}
