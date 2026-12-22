import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCoordinatorDto {
  @ApiProperty({ example: 'Recepção Fernanda Lima' })
  @IsString()
  @IsNotEmpty({ message: 'O nome da recepção é obrigatório.' })
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'recepcao@escolinhabernard.com.br' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  @MaxLength(120)
  email: string;

  @ApiProperty({ example: 'senha123' })
  @IsString()
  @MinLength(8, { message: 'A senha deve ter ao menos 8 caracteres.' })
  @MaxLength(72)
  password: string;
}
