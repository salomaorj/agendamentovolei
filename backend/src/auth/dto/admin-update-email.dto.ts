import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MaxLength } from 'class-validator';

export class AdminUpdateEmailDto {
  @ApiProperty({ description: 'Novo endereço de e-mail' })
  @IsEmail({}, { message: 'Informe um endereço de e-mail válido.' })
  @MaxLength(160)
  email: string;
}
