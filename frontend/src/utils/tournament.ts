import type {
  TournamentCategory,
  TournamentMatch,
  TournamentStatus,
} from '../types';
import { formatDayMonthPtBR } from './date';

export type TournamentSectionTab = 'inscricoes' | 'grupos' | 'chaves';

export type TournamentSummaryStatus =
  | 'in_progress'
  | 'scheduled'
  | 'completed';

export interface TournamentEditionConfig {
  slug: string;
  name: string;
  subtitle: string;
  fallbackDatesLabel: string;
}

export interface TournamentEditionDescriptor {
  slug: string;
  name: string;
  subtitle: string;
  categories: readonly TournamentCategory[];
  status: TournamentSummaryStatus;
  dateSummary: string;
  totalEntries: number;
  totalMatches: number;
  completedMatches: number;
  liveMatchesCount: number;
  pendingMatchesCount: number;
  openRegistrationCategoriesCount: number;
  activeCategoriesCount: number;
}

export interface TournamentOverviewMatch {
  category: TournamentCategory;
  match: TournamentMatch;
  groupName: string | null;
  sideALabel: string;
  sideBLabel: string;
  contextLabel: string;
  isReady: boolean;
}

export const FIM_DE_ANO_TOURNAMENT_CONFIG: TournamentEditionConfig = {
  slug: 'fim-de-ano',
  name: 'Torneio de Fim de Ano',
  subtitle: 'Escolinha Bernard de Vôlei - Arena Shopping Tijuca',
  fallbackDatesLabel: 'Datas a definir',
};

export const DEFAULT_UPCOMING_MATCHES_LIMIT = 6;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ACTIVE_CATEGORY_STATUSES = new Set<TournamentStatus>([
  'groups',
  'knockout',
  'final_group',
]);

export function computeTournamentStatus(
  categories: readonly TournamentCategory[],
): TournamentSummaryStatus {
  if (categories.length === 0) return 'scheduled';

  const hasActivePhaseOrLive = categories.some(
    (cat) =>
      ACTIVE_CATEGORY_STATUSES.has(cat.status) ||
      cat.matches.some((m) => !m.isBye && m.status === 'in_progress'),
  );
  if (hasActivePhaseOrLive) return 'in_progress';

  const allCompleted = categories.every((cat) => cat.status === 'completed');
  if (allCompleted) return 'completed';

  const anyCompleted = categories.some((cat) => cat.status === 'completed');
  if (anyCompleted) return 'in_progress';

  return 'scheduled';
}

export function formatTournamentDatesSummary(
  categories: readonly TournamentCategory[],
  fallback = 'Datas a definir',
): string {
  const uniqueDates = Array.from(
    new Set(
      categories
        .map((c) => c.date.trim())
        .filter((d) => ISO_DATE_RE.test(d)),
    ),
  ).sort((a, b) => a.localeCompare(b));

  if (uniqueDates.length === 0) return fallback;

  const formatted = uniqueDates.map((iso) => formatDayMonthPtBR(iso));
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]} e ${formatted[1]}`;
  return `${formatted.slice(0, -1).join(', ')} e ${formatted[formatted.length - 1]}`;
}

export function buildTournamentEdition(
  config: TournamentEditionConfig,
  categories: readonly TournamentCategory[],
): TournamentEditionDescriptor {
  let totalEntries = 0;
  let totalMatches = 0;
  let completedMatches = 0;
  let liveMatchesCount = 0;
  let pendingMatchesCount = 0;
  let openRegistrationCategoriesCount = 0;
  let activeCategoriesCount = 0;

  for (const cat of categories) {
    totalEntries += cat.entries.length;
    if (cat.status === 'registration' && cat.registrationOpen) {
      openRegistrationCategoriesCount += 1;
    }
    if (ACTIVE_CATEGORY_STATUSES.has(cat.status)) {
      activeCategoriesCount += 1;
    }

    for (const match of cat.matches) {
      if (match.isBye) continue;
      totalMatches += 1;
      if (match.status === 'completed') {
        completedMatches += 1;
      } else if (match.status === 'in_progress') {
        liveMatchesCount += 1;
      } else {
        pendingMatchesCount += 1;
      }
    }
  }

  return {
    slug: config.slug,
    name: config.name,
    subtitle: config.subtitle,
    categories,
    status: computeTournamentStatus(categories),
    dateSummary: formatTournamentDatesSummary(
      categories,
      config.fallbackDatesLabel,
    ),
    totalEntries,
    totalMatches,
    completedMatches,
    liveMatchesCount,
    pendingMatchesCount,
    openRegistrationCategoriesCount,
    activeCategoriesCount,
  };
}

export function selectFeaturedTournament(
  editions: readonly TournamentEditionDescriptor[],
): TournamentEditionDescriptor | null {
  return (
    editions.find((e) => e.status === 'in_progress') ??
    editions.find((e) => e.status === 'scheduled') ??
    editions.find((e) => e.status === 'completed') ??
    null
  );
}

function formatEntrySideLabel(
  entryIds: readonly string[],
  entryNameMap: ReadonlyMap<string, string>,
): string {
  if (entryIds.length === 0) return 'A definir';
  return entryIds
    .map((id) => entryNameMap.get(id) ?? 'Participante')
    .join(' & ');
}

function buildMatchContextLabel(
  match: TournamentMatch,
  groupName: string | null,
): string {
  const rawLabel = match.label.trim();
  const normalized = rawLabel.toLowerCase();

  if (match.stage === 'group') {
    if (!groupName) return rawLabel;
    if (normalized.includes(groupName.toLowerCase())) return rawLabel;
    return `${groupName} · ${rawLabel}`;
  }

  if (match.stage === 'final_group') {
    if (normalized.includes('fase final')) return rawLabel;
    return `Fase Final · ${rawLabel}`;
  }

  const seriesLabel =
    match.series === 'ouro'
      ? 'Série Ouro'
      : match.series === 'prata'
        ? 'Série Prata'
        : 'Mata-Mata';

  if (normalized.includes(seriesLabel.toLowerCase())) {
    return rawLabel;
  }
  return `${seriesLabel} · ${rawLabel}`;
}

export function extractOverviewMatches(
  categories: readonly TournamentCategory[],
  upcomingLimit = DEFAULT_UPCOMING_MATCHES_LIMIT,
): {
  liveMatches: TournamentOverviewMatch[];
  upcomingMatches: TournamentOverviewMatch[];
  totalPendingCount: number;
} {
  const liveMatches: TournamentOverviewMatch[] = [];
  const rankedPending: Array<{
    item: TournamentOverviewMatch;
    slotRank: number;
    categoryHasLiveMatch: boolean;
    categoryDate: string;
    displayOrder: number;
  }> = [];
  let totalPendingCount = 0;

  for (const category of categories) {
    const entryNameMap = new Map<string, string>();
    for (const entry of category.entries) {
      entryNameMap.set(entry.id, entry.displayName);
    }

    const groupNameMap = new Map<string, string>();
    for (const group of category.groups) {
      groupNameMap.set(group.id, group.name);
    }

    const categoryPending: TournamentOverviewMatch[] = [];
    let categoryHasLiveMatch = false;

    for (const match of category.matches) {
      if (match.isBye) continue;

      const groupName = match.groupId
        ? (groupNameMap.get(match.groupId) ?? null)
        : null;
      const isReady =
        match.sideAEntryIds.length > 0 && match.sideBEntryIds.length > 0;
      const item: TournamentOverviewMatch = {
        category,
        match,
        groupName,
        sideALabel: formatEntrySideLabel(match.sideAEntryIds, entryNameMap),
        sideBLabel: formatEntrySideLabel(match.sideBEntryIds, entryNameMap),
        contextLabel: buildMatchContextLabel(match, groupName),
        isReady,
      };

      if (match.status === 'in_progress') {
        categoryHasLiveMatch = true;
        liveMatches.push(item);
      } else if (match.status === 'pending') {
        totalPendingCount += 1;
        categoryPending.push(item);
      }
    }

    categoryPending.sort(
      (a, b) =>
        Number(b.isReady) - Number(a.isReady) ||
        (a.match.scheduleSlot ?? Number.MAX_SAFE_INTEGER) -
          (b.match.scheduleSlot ?? Number.MAX_SAFE_INTEGER) ||
        (a.match.courtNumber ?? 99) - (b.match.courtNumber ?? 99) ||
        a.match.matchNumber - b.match.matchNumber,
    );

    let slotRank = 0;
    let prevKey: string | null = null;
    for (const pendingItem of categoryPending) {
      const slotKey =
        pendingItem.match.scheduleSlot != null
          ? `${pendingItem.isReady ? 'R' : 'W'}:slot:${pendingItem.match.scheduleSlot}`
          : `${pendingItem.isReady ? 'R' : 'W'}:match:${pendingItem.match.id}`;

      if (prevKey !== null && slotKey !== prevKey) {
        slotRank += 1;
      }
      prevKey = slotKey;

      rankedPending.push({
        item: pendingItem,
        slotRank,
        categoryHasLiveMatch,
        categoryDate: category.date.trim() || '9999-99-99',
        displayOrder: category.displayOrder,
      });
    }
  }

  liveMatches.sort(
    (a, b) =>
      (a.match.courtNumber ?? 99) - (b.match.courtNumber ?? 99) ||
      (a.match.scheduleSlot ?? Number.MAX_SAFE_INTEGER) -
        (b.match.scheduleSlot ?? Number.MAX_SAFE_INTEGER) ||
      a.category.displayOrder - b.category.displayOrder ||
      a.match.matchNumber - b.match.matchNumber,
  );

  rankedPending.sort(
    (a, b) =>
      Number(b.item.isReady) - Number(a.item.isReady) ||
      a.categoryDate.localeCompare(b.categoryDate) ||
      Number(b.categoryHasLiveMatch) - Number(a.categoryHasLiveMatch) ||
      a.slotRank - b.slotRank ||
      a.displayOrder - b.displayOrder ||
      (a.item.match.courtNumber ?? 99) - (b.item.match.courtNumber ?? 99) ||
      a.item.match.matchNumber - b.item.match.matchNumber,
  );

  return {
    liveMatches,
    upcomingMatches: rankedPending
      .slice(0, Math.max(0, upcomingLimit))
      .map((entry) => entry.item),
    totalPendingCount,
  };
}

export function canScoreOverviewMatch(
  item: TournamentOverviewMatch,
  canScore: boolean,
): boolean {
  if (!canScore || item.match.isBye) return false;
  if (item.match.stage === 'group') {
    return item.category.status === 'groups';
  }
  if (item.match.stage === 'final_group') {
    return item.category.status === 'final_group';
  }
  return item.isReady;
}

export function getPreferredCategorySection(
  category: TournamentCategory,
): TournamentSectionTab {
  if (
    category.status === 'knockout' ||
    (category.status === 'completed' &&
      category.format !== 'king_of_the_beach')
  ) {
    return 'chaves';
  }
  if (
    category.status === 'groups' ||
    category.status === 'final_group' ||
    category.status === 'completed'
  ) {
    return 'grupos';
  }
  return 'inscricoes';
}

export function getTournamentStatusMeta(status: TournamentSummaryStatus): {
  label: string;
  severity: 'info' | 'warn' | 'success';
} {
  switch (status) {
    case 'in_progress':
      return { label: 'Em andamento', severity: 'warn' };
    case 'scheduled':
      return { label: 'Programado', severity: 'info' };
    case 'completed':
      return { label: 'Encerrado', severity: 'success' };
  }
}

export function getCategoryStatusMeta(status: TournamentStatus): {
  label: string;
  severity: 'info' | 'warn' | 'success' | 'secondary';
} {
  switch (status) {
    case 'registration':
      return { label: 'Inscrições', severity: 'info' };
    case 'groups':
      return { label: 'Grupos', severity: 'warn' };
    case 'knockout':
      return { label: 'Mata-Mata', severity: 'warn' };
    case 'final_group':
      return { label: 'Fase Final', severity: 'warn' };
    case 'completed':
      return { label: 'Encerrado', severity: 'success' };
  }
}

export type TournamentPodiumSeriesKey = 'king' | 'ouro' | 'prata';

export interface TournamentPodiumHighlight {
  key: string;
  tournamentSlug: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  seriesKey: TournamentPodiumSeriesKey;
  seriesLabel: string;
  targetSection: TournamentSectionTab;
  first: string;
  second: string;
  third: string;
}

const PODIUM_SERIES_META: ReadonlyArray<{
  key: TournamentPodiumSeriesKey;
  label: string;
  targetSection: TournamentSectionTab;
}> = [
  { key: 'king', label: 'Rei da Praia', targetSection: 'grupos' },
  { key: 'ouro', label: 'Série Ouro', targetSection: 'chaves' },
  { key: 'prata', label: 'Série Prata', targetSection: 'chaves' },
];

export function extractCompletedPodiumHighlights(
  categories: readonly TournamentCategory[],
  tournamentSlug = FIM_DE_ANO_TOURNAMENT_CONFIG.slug,
): TournamentPodiumHighlight[] {
  const ordered = [...categories].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  );
  const highlights: TournamentPodiumHighlight[] = [];

  for (const category of ordered) {
    if (!category.podium) continue;
    for (const meta of PODIUM_SERIES_META) {
      const sp = category.podium[meta.key];
      const first = sp?.first?.displayName?.trim();
      const second = sp?.second?.displayName?.trim();
      const third = sp?.third?.displayName?.trim();
      if (!first || !second || !third) continue;

      highlights.push({
        key: `${category._id}-${meta.key}`,
        tournamentSlug,
        categoryId: category._id,
        categorySlug: category.slug,
        categoryName: category.name,
        seriesKey: meta.key,
        seriesLabel: meta.label,
        targetSection: meta.targetSection,
        first,
        second,
        third,
      });
    }
  }

  return highlights;
}

export const TOURNAMENT_LIVE_POLL_MS = 3_000;
export const TOURNAMENT_ACTIVE_POLL_MS = 8_000;
export const TOURNAMENT_IDLE_POLL_MS = 30_000;

export function getTournamentPollIntervalMs(
  categories: readonly TournamentCategory[],
): number {
  const hasLiveMatch = categories.some((cat) =>
    cat.matches.some((m) => !m.isBye && m.status === 'in_progress'),
  );
  if (hasLiveMatch) return TOURNAMENT_LIVE_POLL_MS;

  const hasActivePhase = categories.some((cat) =>
    ACTIVE_CATEGORY_STATUSES.has(cat.status),
  );
  if (hasActivePhase) return TOURNAMENT_ACTIVE_POLL_MS;

  return TOURNAMENT_IDLE_POLL_MS;
}

export function selectUpcomingMatchesByCourt(
  allPending: readonly TournamentOverviewMatch[],
): TournamentOverviewMatch[] {
  const selected: TournamentOverviewMatch[] = [];
  const usedCourts = new Set<number>();

  for (const item of allPending) {
    if (selected.length >= 2) break;
    const court = item.match.courtNumber;
    if (court === 1 || court === 2) {
      if (usedCourts.has(court)) continue;
      usedCourts.add(court);
    }
    selected.push(item);
  }

  return selected.sort(
    (a, b) => (a.match.courtNumber ?? 99) - (b.match.courtNumber ?? 99),
  );
}

export function extractHomeUpcomingMatchesByCourt(
  categories: readonly TournamentCategory[],
): TournamentOverviewMatch[] {
  return selectUpcomingMatchesByCourt(
    extractOverviewMatches(categories, Number.MAX_SAFE_INTEGER).upcomingMatches,
  );
}
