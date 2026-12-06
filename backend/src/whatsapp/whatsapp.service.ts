import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface WhatsAppNotificationStudent {
  name: string;
  phone?: string;
}

export interface WaitlistPromotionWhatsAppContext {
  student: WhatsAppNotificationStudent;
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
}

export interface CoachChangedWhatsAppContext {
  student: WhatsAppNotificationStudent;
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
  previousCoachName?: string;
  newCoachName?: string;
}

export interface ClassCancelledWhatsAppContext {
  student: WhatsAppNotificationStudent;
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
  reason?: string;
}

export interface EnrollmentChangedWhatsAppContext {
  student: WhatsAppNotificationStudent;
  action: 'added' | 'removed';
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
  coachName?: string;
}

export interface CheckinOpenedClassSummary {
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel: string;
  coachName?: string;
}

export interface CheckinOpenedWhatsAppContext {
  student: WhatsAppNotificationStudent;
  classes: CheckinOpenedClassSummary[];
}

export interface WhatsAppConnectionStatus {
  configured: boolean;
  connected: boolean;
  state: string;
  instanceName: string;
  error?: string;
}

const ARENA_NAME = 'Escolinha Bernard de Vôlei - Arena Shopping Tijuca';
const REQUEST_TIMEOUT_MS = 10_000;

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly instanceName: string;
  private readonly defaultCountryCode: string;
  private readonly appUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = (
      this.configService.get<string>('EVOLUTION_API_URL') ?? ''
    )
      .trim()
      .replace(/\/+$/, '');
    this.apiKey = (
      this.configService.get<string>('EVOLUTION_API_KEY') ?? ''
    ).trim();
    this.instanceName = (
      this.configService.get<string>('EVOLUTION_INSTANCE_NAME') ?? ''
    ).trim();
    this.defaultCountryCode =
      (
        this.configService.get<string>('EVOLUTION_DEFAULT_COUNTRY_CODE') ?? '55'
      )
        .trim()
        .replace(/\D/g, '') || '55';
    this.appUrl = (this.configService.get<string>('APP_URL') ?? '').trim();

    if (this.isConfigured()) {
      this.logger.log(
        `Integração WhatsApp (Evolution API) configurada (${this.baseUrl}, instância="${this.instanceName}").`,
      );
    } else {
      this.logger.warn(
        'Evolution API não configurada (EVOLUTION_API_URL / EVOLUTION_API_KEY / EVOLUTION_INSTANCE_NAME) — mensagens de WhatsApp serão apenas registradas no log até configurar as variáveis no Coolify.',
      );
    }
  }

  isConfigured(): boolean {
    return (
      this.baseUrl.length > 0 &&
      this.apiKey.length > 0 &&
      this.instanceName.length > 0
    );
  }

  normalizePhoneNumber(rawPhone?: string): string | null {
    if (!rawPhone) return null;
    const trimmed = rawPhone.trim();
    if (!trimmed) return null;

    const hasExplicitPlus = trimmed.startsWith('+');
    let digits = trimmed.replace(/\D/g, '');
    if (!digits) return null;

    // Strip international "00" prefix (e.g. 005521999998888 -> 5521999998888)
    if (!hasExplicitPlus && digits.startsWith('00') && digits.length >= 14) {
      digits = digits.slice(2);
    }

    // Strip trunk prefix "0" after Brazil country code (e.g. +55 021 99999-8888 -> 5521999998888)
    if (
      digits.startsWith(`${this.defaultCountryCode}0`) &&
      (digits.length === 13 || digits.length === 14)
    ) {
      digits = `${this.defaultCountryCode}${digits.slice(this.defaultCountryCode.length + 1)}`;
    }

    // Strip trunk prefix "0" on local Brazilian numbers (e.g. 021999998888)
    if (
      !hasExplicitPlus &&
      digits.startsWith('0') &&
      digits.length >= 11 &&
      digits.length <= 12
    ) {
      digits = digits.slice(1);
    }

    // Standard Brazilian DDD + number (10 or 11 digits) -> prepend country code (55)
    if (!hasExplicitPlus && (digits.length === 10 || digits.length === 11)) {
      return `${this.defaultCountryCode}${digits}`;
    }

    // Reject numbers that are too short to be valid phone numbers
    if (digits.length < 10 || digits.length > 15) {
      return null;
    }

    return digits;
  }

  async notifyPromotedFromWaitlist(
    ctx: WaitlistPromotionWhatsAppContext,
  ): Promise<boolean> {
    const normalizedPhone = this.normalizePhoneNumber(ctx.student.phone);
    if (!normalizedPhone) {
      this.logger.warn(
        `Aluno "${ctx.student.name}" promovido da fila de espera sem telefone/WhatsApp válido cadastrado — envio ignorado.`,
      );
      return false;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';

    const lines = [
      '🏐 *Vaga confirmada na aula!*',
      '',
      `Olá, *${ctx.student.name}*!`,
      'Boa notícia: abriu uma vaga na aula em que você estava na fila de espera e você entrou automaticamente na lista de alunos!',
      '',
      `📍 *Local:* ${ARENA_NAME}`,
      `🏟️ *Quadra:* ${ctx.courtName}`,
      `📅 *Data:* ${formattedDate}`,
      `⏰ *Horário:* ${ctx.startTime} às ${ctx.endTime}`,
      `⭐ *Nível:* ${levelLabel}`,
      '',
      'Caso não possa comparecer, lembre-se de cancelar sua vaga no sistema para liberar o lugar para o próximo da fila.',
    ];

    if (this.appUrl) {
      lines.push('', `🔗 Acesse suas aulas: ${this.appUrl}`);
    }

    return this.sendTextMessage(normalizedPhone, lines.join('\n'));
  }

  async notifyCoachChanged(ctx: CoachChangedWhatsAppContext): Promise<boolean> {
    const normalizedPhone = this.normalizePhoneNumber(ctx.student.phone);
    if (!normalizedPhone) {
      this.logger.warn(
        `Aluno "${ctx.student.name}" sem telefone/WhatsApp válido para aviso de troca de professor — envio ignorado.`,
      );
      return false;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const prevCoach = ctx.previousCoachName?.trim() || 'Não definido';
    const nextCoach = ctx.newCoachName?.trim() || 'A definir';

    const lines = [
      '🏐 *Alteração de professor na aula!*',
      '',
      `Olá, *${ctx.student.name}*!`,
      'Informamos que houve troca de professor na aula em que você está inscrito(a):',
      '',
      `👨‍🏫 *Professor anterior:* ${prevCoach}`,
      `👨‍🏫 *Novo professor:* ${nextCoach}`,
      `📍 *Local:* ${ARENA_NAME}`,
      `🏟️ *Quadra:* ${ctx.courtName}`,
      `📅 *Data:* ${formattedDate}`,
      `⏰ *Horário:* ${ctx.startTime} às ${ctx.endTime}`,
      `⭐ *Nível:* ${levelLabel}`,
    ];

    if (this.appUrl) {
      lines.push('', `🔗 Acesse suas aulas: ${this.appUrl}`);
    }

    return this.sendTextMessage(normalizedPhone, lines.join('\n'));
  }

  async notifyClassCancelled(
    ctx: ClassCancelledWhatsAppContext,
  ): Promise<boolean> {
    const normalizedPhone = this.normalizePhoneNumber(ctx.student.phone);
    if (!normalizedPhone) {
      this.logger.warn(
        `Aluno "${ctx.student.name}" sem telefone/WhatsApp válido para aviso de aula cancelada — envio ignorado.`,
      );
      return false;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const reasonText = ctx.reason?.trim();

    const lines = [
      '❌ *Aula cancelada*',
      '',
      `Olá, *${ctx.student.name}*!`,
      'Infelizmente a aula abaixo foi cancelada:',
      '',
      `📍 *Local:* ${ARENA_NAME}`,
      `🏟️ *Quadra:* ${ctx.courtName}`,
      `📅 *Data:* ${formattedDate}`,
      `⏰ *Horário:* ${ctx.startTime} às ${ctx.endTime}`,
      `⭐ *Nível:* ${levelLabel}`,
    ];

    if (reasonText) {
      lines.push(`📝 *Motivo:* ${reasonText}`);
    }

    if (this.appUrl) {
      lines.push('', `🔗 Consulte a grade de horários: ${this.appUrl}`);
    }

    return this.sendTextMessage(normalizedPhone, lines.join('\n'));
  }

  async notifyEnrollmentChanged(
    ctx: EnrollmentChangedWhatsAppContext,
  ): Promise<boolean> {
    const normalizedPhone = this.normalizePhoneNumber(ctx.student.phone);
    if (!normalizedPhone) {
      this.logger.warn(
        `Aluno "${ctx.student.name}" sem telefone/WhatsApp válido para aviso de alteração na lista da aula — envio ignorado.`,
      );
      return false;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const coachText = ctx.coachName?.trim();

    const lines =
      ctx.action === 'added'
        ? [
            '✅ *Você foi inserido(a) em uma aula!*',
            '',
            `Olá, *${ctx.student.name}*!`,
            'A equipe da escolinha adicionou seu nome na lista de alunos da aula abaixo:',
            '',
            `📍 *Local:* ${ARENA_NAME}`,
            `🏟️ *Quadra:* ${ctx.courtName}`,
            `📅 *Data:* ${formattedDate}`,
            `⏰ *Horário:* ${ctx.startTime} às ${ctx.endTime}`,
            `⭐ *Nível:* ${levelLabel}`,
            ...(coachText ? [`👨‍🏫 *Professor:* ${coachText}`] : []),
            '',
            'Caso não possa comparecer, lembre-se de cancelar sua vaga no sistema para liberar o lugar para outro aluno.',
          ]
        : [
            '⚠️ *Seu nome foi retirado da aula*',
            '',
            `Olá, *${ctx.student.name}*!`,
            'Informamos que a equipe da escolinha retirou seu nome da lista de alunos da aula abaixo:',
            '',
            `📍 *Local:* ${ARENA_NAME}`,
            `🏟️ *Quadra:* ${ctx.courtName}`,
            `📅 *Data:* ${formattedDate}`,
            `⏰ *Horário:* ${ctx.startTime} às ${ctx.endTime}`,
            `⭐ *Nível:* ${levelLabel}`,
            '',
            'Em caso de dúvida, entre em contato com a coordenação da escolinha.',
          ];

    if (this.appUrl) {
      lines.push('', `🔗 Acesse suas aulas: ${this.appUrl}`);
    }

    return this.sendTextMessage(normalizedPhone, lines.join('\n'));
  }

  async notifyCheckinOpened(
    ctx: CheckinOpenedWhatsAppContext,
  ): Promise<boolean> {
    if (ctx.classes.length === 0) return false;

    const normalizedPhone = this.normalizePhoneNumber(ctx.student.phone);
    if (!normalizedPhone) {
      this.logger.warn(
        `Aluno "${ctx.student.name}" sem telefone/WhatsApp válido para aviso de check-in liberado — envio ignorado.`,
      );
      return false;
    }

    let lines: string[];

    if (ctx.classes.length === 1) {
      const item = ctx.classes[0];
      const formattedDate = this.formatDatePtBR(item.date);
      const coachText = item.coachName?.trim();
      lines = [
        '🔔 *Check-in liberado para a aula!*',
        '',
        `Olá, *${ctx.student.name}*!`,
        'O check-in para uma aula do seu nível acabou de abrir. Garanta já a sua vaga:',
        '',
        `📍 *Local:* ${ARENA_NAME}`,
        `🏟️ *Quadra:* ${item.courtName}`,
        `📅 *Data:* ${formattedDate}`,
        `⏰ *Horário:* ${item.startTime} às ${item.endTime}`,
        `⭐ *Nível:* ${item.classLevel}`,
        ...(coachText ? [`👨‍🏫 *Professor:* ${coachText}`] : []),
      ];
    } else {
      const levelLabel = ctx.classes[0].classLevel;
      const classLines = ctx.classes.map((item) => {
        const formattedDate = this.formatDatePtBR(item.date);
        const coachSuffix = item.coachName?.trim()
          ? ` — Prof. ${item.coachName.trim()}`
          : '';
        return `• *${formattedDate} (${item.startTime} às ${item.endTime})* — ${item.courtName}${coachSuffix}`;
      });
      lines = [
        '🔔 *Check-in liberado para aulas do seu nível!*',
        '',
        `Olá, *${ctx.student.name}*!`,
        `O check-in acabou de abrir para *${ctx.classes.length} aulas* de *${levelLabel}* na ${ARENA_NAME}:`,
        '',
        ...classLines,
      ];
    }

    if (this.appUrl) {
      lines.push('', `🔗 Faça seu check-in agora: ${this.appUrl}`);
    }

    return this.sendTextMessage(normalizedPhone, lines.join('\n'));
  }

  async getConnectionState(): Promise<WhatsAppConnectionStatus> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        connected: false,
        state: 'unconfigured',
        instanceName: this.instanceName,
      };
    }

    const endpoint = `${this.baseUrl}/instance/connectionState/${encodeURIComponent(this.instanceName)}`;
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          apikey: this.apiKey,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await this.safeReadText(response);
        return {
          configured: true,
          connected: false,
          state: `http_${response.status}`,
          instanceName: this.instanceName,
          error: body || `Evolution API retornou status ${response.status}.`,
        };
      }

      const data = (await response.json()) as {
        instance?: { state?: string };
        state?: string;
      };
      const state = data?.instance?.state ?? data?.state ?? 'unknown';

      return {
        configured: true,
        connected: state === 'open',
        state,
        instanceName: this.instanceName,
      };
    } catch (error) {
      return {
        configured: true,
        connected: false,
        state: 'unreachable',
        instanceName: this.instanceName,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async sendTestMessage(rawPhone: string, customMessage?: string): Promise<{
    sent: boolean;
    number: string;
  }> {
    const normalizedPhone = this.normalizePhoneNumber(rawPhone);
    if (!normalizedPhone) {
      throw new BadRequestException(
        'Número de WhatsApp inválido. Informe DDD + número (ex: (21) 99999-9999).',
      );
    }

    if (!this.isConfigured()) {
      throw new BadRequestException(
        'Evolution API não está configurada. Defina EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE_NAME no ambiente.',
      );
    }

    const text =
      customMessage?.trim() ||
      `🏐 Teste de conexão WhatsApp — ${ARENA_NAME}. Sua integração com a Evolution API está funcionando!`;

    const sent = await this.sendTextMessage(normalizedPhone, text);
    return { sent, number: normalizedPhone };
  }

  async sendTextMessage(number: string, text: string): Promise<boolean> {
    if (!this.isConfigured()) {
      this.logger.log(
        `[WhatsApp simulado — configure EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE_NAME] Para: ${number}`,
      );
      return false;
    }

    const endpoint = `${this.baseUrl}/message/sendText/${encodeURIComponent(this.instanceName)}`;
    const headers = {
      'Content-Type': 'application/json',
      apikey: this.apiKey,
    };

    try {
      // Evolution API v2 expects { number, text } at the top level
      let response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ number, text }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      // Automatic fallback for legacy Evolution API v1 ({ number, textMessage: { text } })
      if (response.status === 400) {
        const errorBody = await this.safeReadText(response);
        if (errorBody.toLowerCase().includes('textmessage')) {
          response = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({ number, textMessage: { text } }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
        } else {
          this.logger.error(
            `Falha ao enviar WhatsApp via Evolution API para ${number} (HTTP 400): ${errorBody}`,
          );
          return false;
        }
      }

      if (!response.ok) {
        const errorBody = await this.safeReadText(response);
        this.logger.error(
          `Falha ao enviar WhatsApp via Evolution API para ${number} (HTTP ${response.status}): ${errorBody}`,
        );
        return false;
      }

      this.logger.log(
        `Mensagem enviada via WhatsApp (Evolution API) para ${number}.`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `Erro ao conectar na Evolution API para enviar WhatsApp para ${number}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  private formatDatePtBR(iso: string): string {
    const [y, m, d] = iso.split('-');
    return y && m && d ? `${d}/${m}/${y}` : iso;
  }

  private async safeReadText(response: Response): Promise<string> {
    try {
      return await response.text();
    } catch {
      return '';
    }
  }
}
