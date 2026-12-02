import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  const rawCors = process.env.CORS_ORIGIN?.trim();
  const corsOrigins =
    !rawCors || rawCors === '*'
      ? true
      : rawCors.split(',').map((origin) => origin.trim());

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Escolinha Bernard de Vôlei - Arena Shopping Tijuca — Agendamento de Vôlei de Praia')
    .setDescription(
      'API NestJS + MongoDB para gestão de alunos, 2 quadras de vôlei de praia e aulas de hora em hora (até 16 alunos por aula) com perfis de Admin e Aluno.',
    )
    .addBearerAuth()
    .setVersion('1.0.0')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`API rodando em http://localhost:${port}/api`);
  logger.log(`Documentação Swagger em http://localhost:${port}/api/docs`);
}

await bootstrap();
