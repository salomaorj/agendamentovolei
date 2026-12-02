import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      status: 'ok',
      service: 'Arena Sol & Areia — API de Agendamento de Vôlei de Praia',
      courtsAvailable: 2,
      timestamp: new Date().toISOString(),
    };
  }
}
