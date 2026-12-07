import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({
    description: 'ID Token (credential) retornado pelo Google Identity Services',
  })
  @IsString()
  @IsNotEmpty({ message: 'Token do Google não informado.' })
  @MaxLength(4096)
  idToken: string;
}
