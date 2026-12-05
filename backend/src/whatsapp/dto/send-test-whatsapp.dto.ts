import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SendTestWhatsAppDto {
  @ApiProperty({
    description: 'Número de WhatsApp de destino (ex: (21) 99999-9999 ou 5521999999999)',
  })
  @IsString()
  @MinLength(10, { message: 'Informe um número de WhatsApp válido.' })
  @MaxLength(30)
  phone: string;

  @ApiProperty({ required: false, description: 'Mensagem de teste opcional' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
