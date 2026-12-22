import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppService } from './whatsapp.service.js';

function createConfigService(values: Record<string, string | undefined>) {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('WhatsAppService (Evolution API)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normaliza números brasileiros e internacionais corretamente', () => {
    const service = new WhatsAppService(createConfigService({}));

    expect(service.normalizePhoneNumber('(21) 99999-8888')).toBe(
      '5521999998888',
    );
    expect(service.normalizePhoneNumber('(21) 3333-4444')).toBe('552133334444');
    expect(service.normalizePhoneNumber('021 99999-8888')).toBe(
      '5521999998888',
    );
    expect(service.normalizePhoneNumber('+55 (21) 99999-8888')).toBe(
      '5521999998888',
    );
    expect(service.normalizePhoneNumber('+55 (021) 99999-8888')).toBe(
      '5521999998888',
    );
    expect(service.normalizePhoneNumber('005521999998888')).toBe(
      '5521999998888',
    );
    expect(service.normalizePhoneNumber('+1 415 555 0100')).toBe('14155550100');
    expect(service.normalizePhoneNumber('12345')).toBeNull();
    expect(service.normalizePhoneNumber('')).toBeNull();
  });

  it('envia mensagem via Evolution API v2 ao promover aluno da fila de espera', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ key: { id: 'msg-1' } }), { status: 201 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const service = new WhatsAppService(
      createConfigService({
        EVOLUTION_API_URL: 'https://evo.exemplo.com.br/',
        EVOLUTION_API_KEY: 'secret-key-123',
        EVOLUTION_INSTANCE_NAME: 'escolinha volei',
        APP_URL: 'https://volei.exemplo.com.br',
      }),
    );

    const sent = await service.notifyPromotedFromWaitlist({
      student: { name: 'Camila Ferreira', phone: '(21) 98888-7777' },
      courtName: 'Quadra 1',
      date: '2026-12-10',
      startTime: '19:00',
      endTime: '20:00',
      classLevel: 'Intermediário',
    });

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://evo.exemplo.com.br/message/sendText/escolinha%20volei',
    );
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      apikey: 'secret-key-123',
    });

    const body = JSON.parse(options.body as string) as {
      number: string;
      text: string;
    };
    expect(body.number).toBe('5521988887777');
    expect(body.text).toContain('Camila Ferreira');
    expect(body.text).toContain('Quadra 1');
    expect(body.text).toContain('10/12/2026');
    expect(body.text).toContain('19:00 às 20:00');
    expect(body.text).toContain('Intermediário');
    expect(body.text).toContain('https://volei.exemplo.com.br');
  });

  it('faz fallback automático para payload Evolution API v1 quando receber HTTP 400 exigindo textMessage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"message":"textMessage is required"}', { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'PENDING' }), { status: 201 }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const service = new WhatsAppService(
      createConfigService({
        EVOLUTION_API_URL: 'https://evo.exemplo.com.br',
        EVOLUTION_API_KEY: 'key-v1',
        EVOLUTION_INSTANCE_NAME: 'instancia1',
      }),
    );

    const sent = await service.sendTextMessage('5521999998888', 'Olá!');

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, secondOptions] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(secondOptions.body as string)).toEqual({
      number: '5521999998888',
      textMessage: { text: 'Olá!' },
    });
  });

  it('não quebra o fluxo quando Evolution API não estiver configurada ou falhar', async () => {
    const unconfigured = new WhatsAppService(createConfigService({}));
    const unconfiguredResult = await unconfigured.notifyPromotedFromWaitlist({
      student: { name: 'Lucas', phone: '(21) 99999-1111' },
      courtName: 'Quadra 2',
      date: '2026-12-10',
      startTime: '18:00',
      endTime: '19:00',
    });
    expect(unconfiguredResult).toBe(false);

    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    globalThis.fetch = fetchMock as typeof fetch;

    const configured = new WhatsAppService(
      createConfigService({
        EVOLUTION_API_URL: 'https://evo.exemplo.com.br',
        EVOLUTION_API_KEY: 'key',
        EVOLUTION_INSTANCE_NAME: 'instancia1',
      }),
    );

    const failedResult = await configured.notifyPromotedFromWaitlist({
      student: { name: 'Lucas', phone: '(21) 99999-1111' },
      courtName: 'Quadra 2',
      date: '2026-12-10',
      startTime: '18:00',
      endTime: '19:00',
    });
    expect(failedResult).toBe(false);
  });

  it('retorna estado conectado quando Evolution API reporta state=open', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ instance: { state: 'open' } }), {
        status: 200,
      }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const service = new WhatsAppService(
      createConfigService({
        EVOLUTION_API_URL: 'https://evo.exemplo.com.br',
        EVOLUTION_API_KEY: 'key',
        EVOLUTION_INSTANCE_NAME: 'instancia1',
      }),
    );

    const status = await service.getConnectionState();
    expect(status).toEqual({
      configured: true,
      connected: true,
      state: 'open',
      instanceName: 'instancia1',
    });
  });

  it('formata e envia notificações de troca de professor, aula cancelada, entrada/saída e check-in liberado', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ key: { id: 'msg' } }), { status: 201 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const service = new WhatsAppService(
      createConfigService({
        EVOLUTION_API_URL: 'https://evo.exemplo.com.br',
        EVOLUTION_API_KEY: 'key',
        EVOLUTION_INSTANCE_NAME: 'arena',
        APP_URL: 'https://arena.exemplo.com.br',
      }),
    );

    const coachSent = await service.notifyCoachChanged({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      courtName: 'Quadra 1',
      date: '2026-12-12',
      startTime: '18:00',
      endTime: '19:00',
      classLevel: 'Intermediário',
      previousCoachName: 'Prof. Marcos',
      newCoachName: 'Prof. Carla',
    });

    const cancelSent = await service.notifyClassCancelled({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      courtName: 'Quadra 1',
      date: '2026-12-12',
      startTime: '18:00',
      endTime: '19:00',
      classLevel: 'Intermediário',
      reason: 'Chuva forte',
    });

    const addedSent = await service.notifyEnrollmentChanged({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      action: 'added',
      courtName: 'Quadra 2',
      date: '2026-12-13',
      startTime: '19:00',
      endTime: '20:00',
      classLevel: 'Intermediário',
      coachName: 'Prof. Carla',
    });

    const removedSent = await service.notifyEnrollmentChanged({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      action: 'removed',
      courtName: 'Quadra 2',
      date: '2026-12-13',
      startTime: '19:00',
      endTime: '20:00',
      classLevel: 'Intermediário',
    });

    const checkinSent = await service.notifyCheckinOpened({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      classes: [
        {
          courtName: 'Quadra 1',
          date: '2026-12-14',
          startTime: '18:00',
          endTime: '19:00',
          classLevel: 'Intermediário',
          coachName: 'Prof. Carla',
          alreadyEnrolled: true,
          actionUrl: 'https://arena.exemplo.com/aula-rapida?t=tok1',
        },
        {
          courtName: 'Quadra 2',
          date: '2026-12-14',
          startTime: '20:00',
          endTime: '21:00',
          classLevel: 'Intermediário',
          actionUrl: 'https://arena.exemplo.com/aula-rapida?t=tok2',
        },
      ],
    });

    const singlePreEnrolledSent = await service.notifyCheckinOpened({
      student: { name: 'Lucas', phone: '(21) 99999-1000' },
      classes: [
        {
          courtName: 'Quadra 1',
          date: '2026-12-15',
          startTime: '08:00',
          endTime: '09:00',
          classLevel: 'Iniciante',
          alreadyEnrolled: true,
          actionUrl: 'https://arena.exemplo.com/aula-rapida?t=tok3',
        },
      ],
    });

    expect([
      coachSent,
      cancelSent,
      addedSent,
      removedSent,
      checkinSent,
      singlePreEnrolledSent,
    ]).toEqual([true, true, true, true, true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(6);

    const payloads = fetchMock.mock.calls.map(
      (call) => JSON.parse((call[1] as RequestInit).body as string) as {
        number: string;
        text: string;
      },
    );

    expect(payloads[0].text).toContain('Prof. Marcos');
    expect(payloads[0].text).toContain('Prof. Carla');
    expect(payloads[1].text).toContain('Aula cancelada');
    expect(payloads[1].text).toContain('Chuva forte');
    expect(payloads[2].text).toContain('Você foi inserido(a) em uma aula');
    expect(payloads[2].text).toContain('Prof. Carla');
    expect(payloads[3].text).toContain('Seu nome foi retirado da aula');
    expect(payloads[4].text).toContain('2 aulas');
    expect(payloads[4].text).toContain('18:00 às 19:00');
    expect(payloads[4].text).toContain('20:00 às 21:00');
    expect(payloads[4].text).toContain('Seu nome já está na aula');
    expect(payloads[4].text).toContain('tok1');
    expect(payloads[4].text).toContain('tok2');
    expect(payloads[5].text).toContain('Check-in liberado');
    expect(payloads[5].text).toContain(
      'Seu nome já está confirmado nesta aula',
    );
    expect(payloads[5].text).toContain('tok3');
  });
});
