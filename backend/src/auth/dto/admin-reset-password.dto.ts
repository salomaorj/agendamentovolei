import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class AdminResetPasswordDto {
  @ApiProperty({ description: 'Nova senha de acesso (mínimo 8 caracteres)' })
  @IsString()
  @MinLength(8, { message: 'A nova senha deve ter ao menos 8 caracteres.' })
  @MaxLength(72)
  newPassword: string;

  @ApiProperty({ description: 'Confirmação da nova senha' })
  @IsString()
  @MinLength(8, { message: 'Confirme a nova senha.' })
  @MaxLength(72)
  confirmPassword: string;
}
