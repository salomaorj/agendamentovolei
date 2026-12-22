import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MaxLength } from 'class-validator';

export class AdminPurgeUserDto {
  @ApiProperty({
    description:
      'E-mail do usuário/aluno a ser removido completamente do sistema',
  })
  @IsEmail({}, { message: 'Informe um endereço de e-mail válido.' })
  @MaxLength(160)
  email: string;
}
