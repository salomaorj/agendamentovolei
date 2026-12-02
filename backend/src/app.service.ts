import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      status: 'ok',
      service:
        'Escolinha Bernard de Vôlei - Arena Shopping Tijuca — API de Agendamento de Vôlei de Praia',
      courtsAvailable: 2,
      timestamp: new Date().toISOString(),
    };
  }
}
