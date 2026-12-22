export type ParqHealthQuestionKey =
  | 'heartOrBloodPressureIssue'
  | 'chestPainDuringActivity'
  | 'chestPainLastMonth'
  | 'boneOrJointIssue'
  | 'dizzinessOrLossOfConsciousness'
  | 'continuousMedication'
  | 'continuousMedicalTreatment'
  | 'heartOrPressureTreatment'
  | 'surgeryAffectingActivity'
  | 'otherMedicalReason';

export interface ParqHealthQuestion {
  key: ParqHealthQuestionKey;
  label: string;
}

export const PARQ_FORM_TITLE = 'Cadastro de aluno + PAR-Q';

export const PARQ_SECTION_INTRO =
  'Esse questionário tem por objetivo identificar a necessidade de avaliação por um médico antes do início ou do aumento no nível de atividade física.';

export const PARQ_DECLARATION_TEXT =
  'DECLARO QUE ESTOU CIENTE DE QUE É RECOMENDÁVEL CONVERSAR COM UM MÉDICO ANTES DE INICIAR OU AUMENTAR O NÍVEL DE ATIVIDADE FÍSICA PRETENDIDO, ASSUMINDO PLENA RESPONSABILIDADE DE REALIZAÇÃO DE QUALQUER ATIVIDADE FÍSICA SEM O ATENDIMENTO DESTA RECOMENDAÇÃO.';

export const PARQ_HEALTH_QUESTIONS: readonly ParqHealthQuestion[] = [
  {
    key: 'heartOrBloodPressureIssue',
    label:
      'Algum médico já disse que você possui algum problema de coração ou pressão arterial e que somente deveria praticar atividade física supervisionado por profissional de saúde?',
  },
  {
    key: 'chestPainDuringActivity',
    label: 'Você sente dores no peito ao praticar atividade física?',
  },
  {
    key: 'chestPainLastMonth',
    label:
      'No último mês você sentiu dores no peito ao praticar atividade física?',
  },
  {
    key: 'boneOrJointIssue',
    label:
      'Você possui algum problema ósseo ou articular que pode ser afetado ou agravado pela atividade física?',
  },
  {
    key: 'dizzinessOrLossOfConsciousness',
    label:
      'Você possui algum desequilíbrio devido a tontura e/ou perda momentânea da consciência?',
  },
  {
    key: 'continuousMedication',
    label: 'Você toma atualmente algum tipo de medicação de uso contínuo?',
  },
  {
    key: 'continuousMedicalTreatment',
    label:
      'Você realiza algum tipo de tratamento médico contínuo que possa ser afetado ou prejudicado com atividade física?',
  },
  {
    key: 'heartOrPressureTreatment',
    label:
      'Você realiza algum tipo de tratamento médico contínuo para pressão arterial ou problema cardíaco?',
  },
  {
    key: 'surgeryAffectingActivity',
    label:
      'Você já se submeteu algum tipo de cirurgia que comprometa de alguma forma a atividade física?',
  },
  {
    key: 'otherMedicalReason',
    label:
      'Você sabe de alguma outra razão pela qual a atividade física possa eventualmente comprometer sua saúde?',
  },
] as const;

export function computeParqHasMedicalRisk(
  answers: Record<ParqHealthQuestionKey, boolean | null>,
): boolean {
  return PARQ_HEALTH_QUESTIONS.some((q) => answers[q.key] === true);
}

export function formatCpfInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function isValidCpfFormat(value: string): boolean {
  return /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(value.trim());
}

const birthDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatBirthDateBR(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (Number.isNaN(date.getTime())) return isoDate;
  return birthDateFormatter.format(date);
}

const brasiliaYearFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
});

export function getCurrentBrasiliaYear(now: Date = new Date()): number {
  return Number(brasiliaYearFormatter.format(now));
}

export function resolveParqYear(parq: {
  referenceYear?: number;
  submittedAt?: string;
}): number {
  if (
    typeof parq.referenceYear === 'number' &&
    Number.isInteger(parq.referenceYear) &&
    parq.referenceYear >= 2000
  ) {
    return parq.referenceYear;
  }
  if (parq.submittedAt) {
    const parsed = new Date(parq.submittedAt);
    if (!Number.isNaN(parsed.getTime())) {
      return getCurrentBrasiliaYear(parsed);
    }
  }
  return getCurrentBrasiliaYear();
}

export interface ParqAnnualStatus {
  state: 'valid' | 'attention' | 'expired' | 'pending';
  label: string;
  shortLabel: string;
  severity: 'success' | 'warn' | 'secondary';
  year: number | null;
  currentYear: number;
}

export function getParqAnnualStatus(
  parq:
    | {
        hasMedicalRisk?: boolean;
        referenceYear?: number;
        submittedAt?: string;
      }
    | null
    | undefined,
  currentYear: number = getCurrentBrasiliaYear(),
): ParqAnnualStatus {
  if (!parq) {
    return {
      state: 'pending',
      label: 'Pendente',
      shortLabel: 'PAR-Q: Pendente',
      severity: 'secondary',
      year: null,
      currentYear,
    };
  }

  const year = resolveParqYear(parq);
  if (year < currentYear) {
    return {
      state: 'expired',
      label: `Vencido (${year})`,
      shortLabel: `PAR-Q: Vencido (${year})`,
      severity: 'warn',
      year,
      currentYear,
    };
  }

  if (parq.hasMedicalRisk) {
    return {
      state: 'attention',
      label: `Atenção médica (${year})`,
      shortLabel: `PAR-Q ${year}: Atenção médica`,
      severity: 'warn',
      year,
      currentYear,
    };
  }

  return {
    state: 'valid',
    label: `Válido (${year})`,
    shortLabel: `PAR-Q ${year}: Preenchido`,
    severity: 'success',
    year,
    currentYear,
  };
}
