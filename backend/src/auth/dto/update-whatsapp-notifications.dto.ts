import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateWhatsAppNotificationsDto {
  @ApiPropertyOptional({
    description:
      'Receber WhatsApp ao sair da fila de espera e entrar na lista de alunos da aula',
  })
  @IsOptional()
  @IsBoolean({ message: 'Valor inválido para notificação da fila de espera.' })
  waitlistPromoted?: boolean;

  @ApiPropertyOptional({
    description: 'Receber WhatsApp quando houver troca de professor na aula',
  })
  @IsOptional()
  @IsBoolean({ message: 'Valor inválido para notificação de troca de professor.' })
  coachChanged?: boolean;

  @ApiPropertyOptional({
    description: 'Receber WhatsApp quando uma aula inscrita for cancelada',
  })
  @IsOptional()
  @IsBoolean({ message: 'Valor inválido para notificação de aula cancelada.' })
  classCancelled?: boolean;

  @ApiPropertyOptional({
    description:
      'Receber WhatsApp quando uma aula do seu nível for liberada para check-in',
  })
  @IsOptional()
  @IsBoolean({
    message: 'Valor inválido para notificação de liberação de check-in.',
  })
  checkinOpened?: boolean;

  @ApiPropertyOptional({
    description:
      'Receber WhatsApp quando a equipe inserir ou retirar seu nome de uma aula',
  })
  @IsOptional()
  @IsBoolean({
    message:
      'Valor inválido para notificação de inserção ou retirada de aula.',
  })
  enrollmentChanged?: boolean;
}
