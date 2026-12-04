import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RentalStatus } from '../schemas/rental.schema.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateRentalDto {
  @ApiProperty({ description: 'ID da quadra (Quadra 1 ou Quadra 2)' })
  @IsMongoId({ message: 'ID da quadra inválido.' })
  @IsNotEmpty()
  courtId: string;

  @ApiProperty({ example: '2026-12-05' })
  @Matches(DATE_REGEX, { message: 'A data deve estar no formato YYYY-MM-DD.' })
  date: string;

  @ApiProperty({
    example: '14:00',
    description: 'Horário inicial do aluguel (HH:MM)',
  })
  @Matches(TIME_HHMM_REGEX, {
    message: 'Informe o horário inicial no formato HH:MM.',
  })
  startTime: string;

  @ApiPropertyOptional({
    example: '15:00',
    description:
      'Horário final do aluguel (HH:MM — se omitido, calculado automaticamente como início + 1h)',
  })
  @IsOptional()
  @Matches(TIME_HHMM_REGEX, {
    message: 'Informe o horário final no formato HH:MM.',
  })
  endTime?: string;

  @ApiProperty({
    example: 150,
    description: 'Valor do aluguel da quadra em reais (BRL)',
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Informe um valor válido em reais (até 2 casas decimais).' },
  )
  @Min(0, { message: 'O valor do aluguel não pode ser negativo.' })
  @Max(100000, { message: 'O valor do aluguel excede o limite permitido.' })
  price: number;

  @ApiPropertyOptional({
    enum: RentalStatus,
    default: RentalStatus.AVAILABLE,
  })
  @IsOptional()
  @IsEnum(RentalStatus)
  status?: RentalStatus;

  @ApiPropertyOptional({ example: 'Chuva / condições climáticas' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cancellationReason?: string;

  @ApiPropertyOptional({ example: 'Inclui bolas e rede oficial' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({
    example: [6, 0],
    description:
      'Dias da semana em que o horário de aluguel se repete (0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb)',
    type: [Number],
  })
  @IsOptional()
  @IsArray({ message: 'Os dias de repetição devem ser uma lista.' })
  @ArrayMaxSize(7)
  @IsInt({
    each: true,
    message: 'Cada dia da semana deve ser um número de 0 a 6.',
  })
  @Min(0, { each: true })
  @Max(6, { each: true })
  repeatDaysOfWeek?: number[];

  @ApiPropertyOptional({
    example: '2027-12-01',
    description:
      'Data de término opcional da recorrência (YYYY-MM-DD). Se omitida, repete pelos próximos 12 meses.',
  })
  @IsOptional()
  @Matches(DATE_REGEX, {
    message: 'A data de término deve estar no formato YYYY-MM-DD.',
  })
  repeatEndDate?: string;
}
