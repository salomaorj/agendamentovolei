import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto.js';

export class UpdateBookingDto extends PartialType(CreateBookingDto) {
  @ApiPropertyOptional({
    description:
      'Quando true em uma aula recorrente, replica os alunos pré-cadastrados e a regra de liberação do check-in para as aulas futuras da série.',
  })
  @IsOptional()
  @IsBoolean()
  applyToFutureSeries?: boolean;
}
