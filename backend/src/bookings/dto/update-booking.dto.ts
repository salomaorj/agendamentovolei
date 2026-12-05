import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto.js';

export class UpdateBookingDto extends PartialType(CreateBookingDto) {
  @ApiPropertyOptional({
    description:
      'Quando true em uma aula recorrente, aplica todas as alterações (quadra, dias da semana, horários, nível, classificação, professor, status, alunos, check-in e observações) às aulas futuras da série.',
  })
  @IsOptional()
  @IsBoolean()
  applyToFutureSeries?: boolean;
}
