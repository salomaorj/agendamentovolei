import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateRentalDto } from './create-rental.dto.js';

export class UpdateRentalDto extends PartialType(CreateRentalDto) {
  @ApiPropertyOptional({
    description:
      'Quando true, libera a reserva atual de aluno e devolve o horário para status disponível.',
  })
  @IsOptional()
  @IsBoolean()
  releaseReservation?: boolean;

  @ApiPropertyOptional({
    description:
      'Quando true em um aluguel recorrente, aplica o valor e observações também aos horários futuros da série.',
  })
  @IsOptional()
  @IsBoolean()
  applyToFutureSeries?: boolean;
}
