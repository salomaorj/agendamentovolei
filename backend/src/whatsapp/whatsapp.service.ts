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
  actionUrl?: string;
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
  actionUrl?: string;
}

export interface ClassCancelledWhatsAppContext {
  student: WhatsAppNotificationStudent;
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
  reason?: string;
  actionUrl?: string;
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
  actionUrl?: string;
}

export interface CheckinOpenedClassSummary {
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel: string;
  coachName?: string;
  alreadyEnrolled?: boolean;
  actionUrl?: string;
}

export interface CheckinOpenedWhatsAppContext {
  student: WhatsAppNotificationStudent;
  classes: CheckinOpenedClassSummary[];
  actionUrl?: string;
}

export interface WhatsAppDispatchLogEntry {
  at: string;
  number: string;
  event: string;
  status: 'sent' | 'failed' | 'not_configured';
  detail?: string;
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
    const rawBaseUrl = WhatsAppService.sanitizeEnv(
      this.configService.get<string>('EVOLUTION_API_URL'),
    )
      .replace(/\/+$/, '')
      .replace(/\/manager$/i, '')
      .replace(/\/+$/, '');
    this.baseUrl = WhatsAppService.validateBaseUrl(rawBaseUrl);
    this.apiKey = WhatsAppService.sanitizeEnv(
      this.configService.get<string>('EVOLUTION_API_KEY'),
    );
    this.instanceName = WhatsAppService.sanitizeEnv(
      this.configService.get<string>('EVOLUTION_INSTANCE_NAME'),
    );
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

    // Número local sem DDD (8 ou 9 dígitos) -> assume DDD padrão da arena (21)
    if (
      !hasExplicitPlus &&
      this.defaultCountryCode === '55' &&
      (digits.length === 9 ? digits.startsWith('9') : /^[2-9]\d{7}$/.test(digits))
    ) {
      return `55${process.env.EVOLUTION_DEFAULT_DDD?.replace(/\D/g, '') || '21'}${digits}`;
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

  private appendActionLink(
    lines: string[],
    actionUrl: string | undefined,
    label: string,
    fallbackLabel?: string,
  ): void {
    const cleanActionUrl = actionUrl?.trim();
    if (cleanActionUrl) {
      lines.push('', `🔗 ${label}: ${cleanActionUrl}`);
      return;
    }
    if (this.appUrl) {
      lines.push('', `🔗 ${fallbackLabel ?? label}: ${this.appUrl}`);
    }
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
      'Caso não possa comparecer, lembre-se de cancelar sua vaga para liberar o lugar para o próximo da fila.',
    ];

    this.appendActionLink(
      lines,
      ctx.actionUrl,
      'Gerenciar minha vaga (entrar/sair)',
      'Acesse suas aulas',
    );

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

    this.appendActionLink(
      lines,
      ctx.actionUrl,
      'Gerenciar minha vaga (entrar/sair)',
      'Acesse suas aulas',
    );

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

    this.appendActionLink(
      lines,
      ctx.actionUrl,
      'Ver detalhes da aula',
      'Consulte a grade de horários',
    );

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
            'Caso não possa comparecer, lembre-se de cancelar sua vaga para liberar o lugar para outro aluno.',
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

    this.appendActionLink(
      lines,
      ctx.actionUrl,
      ctx.action === 'added'
        ? 'Gerenciar minha vaga (sair se não for)'
        : 'Ver aula (entrar novamente se desejar)',
      'Acesse suas aulas',
    );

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
        item.alreadyEnrolled
          ? 'O check-in para a aula do seu nível acabou de abrir!'
          : 'O check-in para uma aula do seu nível acabou de abrir. Garanta já a sua vaga:',
        '',
        `📍 *Local:* ${ARENA_NAME}`,
        `🏟️ *Quadra:* ${item.courtName}`,
        `📅 *Data:* ${formattedDate}`,
        `⏰ *Horário:* ${item.startTime} às ${item.endTime}`,
        `⭐ *Nível:* ${item.classLevel}`,
        ...(coachText ? [`👨‍🏫 *Professor:* ${coachText}`] : []),
      ];

      if (item.alreadyEnrolled) {
        lines.push(
          '',
          '⚠️ *Seu nome já está confirmado nesta aula!* Caso não possa comparecer, retire sua vaga pelo link abaixo para liberar o lugar para outro aluno.',
        );
      }

      this.appendActionLink(
        lines,
        item.actionUrl ?? ctx.actionUrl,
        item.alreadyEnrolled
          ? 'Confirmar ou retirar minha vaga'
          : 'Entrar ou gerenciar sua vaga',
        'Faça seu check-in agora',
      );
    } else {
      const levelLabel = ctx.classes[0].classLevel;
      const hasAnyDirectLink = ctx.classes.some((item) =>
        Boolean(item.actionUrl?.trim()),
      );
      const classLines = ctx.classes.flatMap((item) => {
        const formattedDate = this.formatDatePtBR(item.date);
        const coachSuffix = item.coachName?.trim()
          ? ` — Prof. ${item.coachName.trim()}`
          : '';
        const enrolledNote = item.alreadyEnrolled
          ? ' — _Seu nome já está na aula (caso não vá, retire sua vaga)_'
          : '';
        const entries = [
          `• *${formattedDate} (${item.startTime} às ${item.endTime})* — ${item.courtName}${coachSuffix}${enrolledNote}`,
        ];
        const link = item.actionUrl?.trim();
        if (link) {
          entries.push(
            `   🔗 ${item.alreadyEnrolled ? 'Gerenciar/retirar vaga' : 'Entrar/gerenciar vaga'}: ${link}`,
          );
        }
        return entries;
      });
      lines = [
        '🔔 *Check-in liberado para aulas do seu nível!*',
        '',
        `Olá, *${ctx.student.name}*!`,
        `O check-in acabou de abrir para *${ctx.classes.length} aulas* de *${levelLabel}* na ${ARENA_NAME}:`,
        '',
        ...classLines,
      ];

      if (!hasAnyDirectLink) {
        this.appendActionLink(
          lines,
          ctx.actionUrl,
          'Faça seu check-in agora',
          'Faça seu check-in agora',
        );
      }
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
        redirect: 'error',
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

  private readonly dispatchLog: WhatsAppDispatchLogEntry[] = [];
  private sendQueue: Promise<unknown> = Promise.resolve();

  getRecentDispatches(): WhatsAppDispatchLogEntry[] {
    return [...this.dispatchLog];
  }

  private recordDispatch(entry: WhatsAppDispatchLogEntry): void {
    this.dispatchLog.unshift(entry);
    if (this.dispatchLog.length > 30) this.dispatchLog.length = 30;
  }

  private static sanitizeEnv(value: string | undefined): string {
    return (value ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
  }

  private static validateBaseUrl(rawUrl: string): string {
    if (!rawUrl) return '';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return '';
      }
      return rawUrl;
    } catch {
      return '';
    }
  }

  /** Serializa os envios (a sessão Baileys perde mensagens em requisições simultâneas). */
  async sendTextMessage(number: string, text: string): Promise<boolean> {
    const run = this.sendQueue.then(async () => {
      const result = await this.doSendTextMessage(number, text);
      await new Promise((resolve) => setTimeout(resolve, 400));
      return result;
    });
    this.sendQueue = run.catch(() => undefined);
    return run;
  }

  private async postText(
    endpoint: string,
    number: string,
    text: string,
  ): Promise<{ ok: boolean; status: number; body: string }> {
    const headers = {
      'Content-Type': 'application/json',
      apikey: this.apiKey,
    };
    const variants: unknown[] = [
      { number, text },
      { number, textMessage: { text } },
      {
        number,
        options: { delay: 1200, presence: 'composing' },
        textMessage: { text },
      },
    ];
    let last = { ok: false, status: 0, body: '' };
    for (const payload of variants) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) return { ok: true, status: response.status, body: '' };
      const body = await this.safeReadText(response);
      last = { ok: false, status: response.status, body };
      if (response.status !== 400 && response.status !== 422) break;
      if (/exists"?\s*:\s*false/i.test(body)) break; // número inexistente, não é erro de payload
    }
    return last;
  }

  private async doSendTextMessage(
    number: string,
    text: string,
  ): Promise<boolean> {
    const at = new Date().toISOString();
    const event = text.split('\n')[0]?.slice(0, 60) ?? '';
    if (!this.isConfigured()) {
      this.logger.log(
        `[WhatsApp simulado — configure EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE_NAME] Para: ${number}`,
      );
      this.recordDispatch({
        at,
        number,
        event,
        status: 'not_configured',
        detail: 'Evolution API não configurada',
      });
      return false;
    }

    const endpoint = `${this.baseUrl}/message/sendText/${encodeURIComponent(this.instanceName)}`;
    const candidates = [number];
    // Brasil: tenta com/sem o 9º dígito quando o número não existe no WhatsApp
    const m = /^55(\d{2})(9?)(\d{8})$/.exec(number);
    if (m) candidates.push(m[2] ? `55${m[1]}${m[3]}` : `55${m[1]}9${m[3]}`);

    let lastError = '';
    try {
      for (const candidate of candidates) {
        const result = await this.postText(endpoint, candidate, text);
        if (result.ok) {
          this.logger.log(
            `Mensagem enviada via WhatsApp (Evolution API) para ${candidate}.`,
          );
          this.recordDispatch({ at, number: candidate, event, status: 'sent' });
          return true;
        }
        lastError = `HTTP ${result.status}: ${result.body.slice(0, 300)}`;
        this.logger.error(
          `Falha ao enviar WhatsApp via Evolution API para ${candidate} (${lastError})`,
        );
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Erro ao conectar na Evolution API para enviar WhatsApp para ${number}: ${lastError}`,
      );
    }
    this.recordDispatch({
      at,
      number,
      event,
      status: 'failed',
      detail: lastError,
    });
    return false;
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
