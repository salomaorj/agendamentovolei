import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(6, { message: 'Informe a senha atual.' })
  currentPassword: string;

  @ApiProperty()
  @IsString()
  @MinLength(6, { message: 'A nova senha deve ter ao menos 6 caracteres.' })
  @MaxLength(72)
  newPassword: string;
}
