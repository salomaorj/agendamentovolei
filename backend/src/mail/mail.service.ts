import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

export interface NotificationStudent {
  name: string;
  email?: string;
}

export interface ClassNotificationContext {
  students: NotificationStudent[];
  courtName: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel?: string;
  reason?: string;
}

const ARENA_NAME = 'Escolinha Bernard de Vôlei - Arena Shopping Tijuca';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly appUrl: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    const port = Number(this.configService.get<string>('SMTP_PORT') || 587);
    const secureRaw = this.configService
      .get<string>('SMTP_SECURE')
      ?.trim()
      .toLowerCase();
    const secure = secureRaw === 'true' || port === 465;
    const user = this.configService.get<string>('SMTP_USER')?.trim();
    const pass = this.configService.get<string>('SMTP_PASS')?.trim();

    this.fromAddress =
      this.configService.get<string>('SMTP_FROM')?.trim() ||
      (user ? `${ARENA_NAME} <${user}>` : `${ARENA_NAME} <no-reply@escolinhabernard.com.br>`);
    this.appUrl = this.configService.get<string>('APP_URL')?.trim() || '';

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        ...(user && pass ? { auth: { user, pass } } : {}),
      });
      this.logger.log(
        `Serviço de e-mail SMTP configurado (${host}:${port}, secure=${secure}).`,
      );
    } else {
      this.transporter = null;
      this.logger.warn(
        'SMTP_HOST não configurado — notificações por e-mail serão apenas registradas no log até configurar as variáveis SMTP no Coolify.',
      );
    }
  }

  async notifyClassCancelled(ctx: ClassNotificationContext): Promise<void> {
    const recipients = ctx.students.filter(
      (s) => typeof s.email === 'string' && s.email.trim().length > 0,
    );
    if (recipients.length === 0) {
      return;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const reasonText =
      ctx.reason?.trim() || 'Cancelamento realizado pela administração.';

    const subject = `Aula cancelada — ${ctx.courtName} (${formattedDate} às ${ctx.startTime})`;

    await Promise.allSettled(
      recipients.map(async (student) => {
        const text = [
          `Olá, ${student.name}!`,
          '',
          `Informamos que a aula em que você estava inscrito(a) foi cancelada:`,
          `- Local: ${ARENA_NAME}`,
          `- Quadra: ${ctx.courtName}`,
          `- Data: ${formattedDate}`,
          `- Horário: ${ctx.startTime} às ${ctx.endTime}`,
          `- Nível: ${levelLabel}`,
          `- Motivo: ${reasonText}`,
          '',
          this.appUrl
            ? `Consulte outros horários disponíveis em: ${this.appUrl}`
            : 'Consulte o painel de horários para reservar outra aula disponível.',
        ].join('\n');

        const html = this.buildHtmlTemplate({
          badgeText: 'Aula Cancelada',
          badgeColor: '#c23b3b',
          badgeBg: '#fde8e8',
          studentName: student.name,
          intro:
            'Informamos que a aula em que você estava inscrito(a) foi cancelada pela administração.',
          courtName: ctx.courtName,
          formattedDate,
          startTime: ctx.startTime,
          endTime: ctx.endTime,
          levelLabel,
          highlightLabel: 'Motivo do cancelamento',
          highlightValue: reasonText,
        });

        await this.sendMail(student.email!.trim(), subject, text, html);
      }),
    );
  }

  async notifyStudentsRemoved(ctx: ClassNotificationContext): Promise<void> {
    const recipients = ctx.students.filter(
      (s) => typeof s.email === 'string' && s.email.trim().length > 0,
    );
    if (recipients.length === 0) {
      return;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const subject = `Alteração na sua reserva — ${ctx.courtName} (${formattedDate} às ${ctx.startTime})`;

    await Promise.allSettled(
      recipients.map(async (student) => {
        const text = [
          `Olá, ${student.name}!`,
          '',
          `Informamos que o seu nome foi retirado da lista de alunos da seguinte aula pela administração:`,
          `- Local: ${ARENA_NAME}`,
          `- Quadra: ${ctx.courtName}`,
          `- Data: ${formattedDate}`,
          `- Horário: ${ctx.startTime} às ${ctx.endTime}`,
          `- Nível: ${levelLabel}`,
          '',
          'Em caso de dúvidas ou para escolher outro horário, entre em contato com a administração ou acesse a grade de horários.',
          ...(this.appUrl ? ['', `Acesse: ${this.appUrl}`] : []),
        ].join('\n');

        const html = this.buildHtmlTemplate({
          badgeText: 'Inscrição Removida',
          badgeColor: '#b55200',
          badgeBg: '#fff0dd',
          studentName: student.name,
          intro:
            'Informamos que o seu nome foi retirado da lista de alunos da aula abaixo pela administração.',
          courtName: ctx.courtName,
          formattedDate,
          startTime: ctx.startTime,
          endTime: ctx.endTime,
          levelLabel,
        });

        await this.sendMail(student.email!.trim(), subject, text, html);
      }),
    );
  }

  async notifyPromotedFromWaitlist(
    ctx: Omit<ClassNotificationContext, 'students'> & {
      student: NotificationStudent;
    },
  ): Promise<void> {
    const email = ctx.student.email?.trim();
    if (!email) {
      return;
    }

    const formattedDate = this.formatDatePtBR(ctx.date);
    const levelLabel = ctx.classLevel || 'Iniciante';
    const subject = `Vaga confirmada! Você entrou na aula — ${ctx.courtName} (${formattedDate} às ${ctx.startTime})`;

    const text = [
      `Olá, ${ctx.student.name}!`,
      '',
      `Boa notícia! Abriu uma vaga na aula em que você estava na fila de espera e sua inscrição foi confirmada automaticamente:`,
      `- Local: ${ARENA_NAME}`,
      `- Quadra: ${ctx.courtName}`,
      `- Data: ${formattedDate}`,
      `- Horário: ${ctx.startTime} às ${ctx.endTime}`,
      `- Nível: ${levelLabel}`,
      '',
      'Caso não possa comparecer, lembre-se de cancelar sua vaga no sistema para liberar o lugar para o próximo da fila.',
      ...(this.appUrl ? ['', `Acesse suas aulas: ${this.appUrl}`] : []),
    ].join('\n');

    const html = this.buildHtmlTemplate({
      badgeText: 'Vaga Confirmada · Fila de Espera',
      badgeColor: '#17664c',
      badgeBg: '#e4f5ee',
      studentName: ctx.student.name,
      intro:
        'Boa notícia! Abriu uma vaga na aula em que você estava na fila de espera e você entrou automaticamente.',
      courtName: ctx.courtName,
      formattedDate,
      startTime: ctx.startTime,
      endTime: ctx.endTime,
      levelLabel,
    });

    await this.sendMail(email, subject, text, html);
  }

  private async sendMail(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<void> {
    if (!this.transporter) {
      this.logger.log(
        `[E-mail simulado — configure SMTP_HOST] Para: ${to} | Assunto: ${subject}`,
      );
      return;
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject,
        text,
        html,
      });
      this.logger.log(`Notificação enviada por e-mail para ${to}: ${subject}`);
    } catch (error) {
      this.logger.error(
        `Falha ao enviar e-mail para ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private buildHtmlTemplate(params: {
    badgeText: string;
    badgeColor: string;
    badgeBg: string;
    studentName: string;
    intro: string;
    courtName: string;
    formattedDate: string;
    startTime: string;
    endTime: string;
    levelLabel: string;
    highlightLabel?: string;
    highlightValue?: string;
  }): string {
    const e = (val: string) => this.escapeHtml(val);
    const ctaHtml = this.appUrl
      ? `<p style="margin:24px 0 0;"><a href="${e(this.appUrl)}" style="display:inline-block;background:#d9622b;color:#ffffff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px;">Ver Grade de Horários</a></p>`
      : '';
    const highlightHtml =
      params.highlightLabel && params.highlightValue
        ? `<div style="margin-top:14px;padding:12px 14px;border-radius:8px;background:#fff4f2;border:1px solid #f5c2b8;color:#9b1c1c;"><strong>${e(params.highlightLabel)}:</strong> ${e(params.highlightValue)}</div>`
        : '';

    return `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px;background:#faf7f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#142d4c;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e6ddd0;border-radius:14px;padding:28px;">
      <div style="margin-bottom:14px;">
        <span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${params.badgeBg};color:${params.badgeColor};">
          ${e(params.badgeText)}
        </span>
      </div>
      <h2 style="margin:0 0 8px;font-size:18px;color:#142d4c;">${e(ARENA_NAME)}</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#334e68;">
        Olá, <strong>${e(params.studentName)}</strong>!<br />
        ${e(params.intro)}
      </p>
      <div style="background:#faf7f2;border:1px solid #e6ddd0;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.7;">
        <div><strong>Quadra:</strong> ${e(params.courtName)}</div>
        <div><strong>Data:</strong> ${e(params.formattedDate)}</div>
        <div><strong>Horário:</strong> ${e(params.startTime)} às ${e(params.endTime)}</div>
        <div><strong>Nível:</strong> ${e(params.levelLabel)}</div>
      </div>
      ${highlightHtml}
      ${ctaHtml}
      <p style="margin:24px 0 0;font-size:12px;color:#62758a;">
        Esta é uma notificação automática da ${e(ARENA_NAME)}.
      </p>
    </div>
  </body>
</html>`;
  }

  private formatDatePtBR(iso: string): string {
    const [y, m, d] = iso.split('-');
    return y && m && d ? `${d}/${m}/${y}` : iso;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
