import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class QuickClassActionDto {
  @ApiProperty({
    description:
      'Token temporário assinado enviado no link da mensagem de WhatsApp',
  })
  @IsString()
  @IsNotEmpty({ message: 'Token de acesso obrigatório.' })
  @MaxLength(2048)
  token: string;
}
