import { BadRequestException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  TournamentEntry,
  TournamentFormat,
  TournamentGroup,
  TournamentMatch,
  TournamentMatchRound,
  TournamentMatchStatus,
  TournamentPlayerRef,
  TournamentSeries,
  TournamentSetScore,
  TournamentStatus,
} from './schemas/tournament-category.schema.js';

export type RngFn = (maxExclusive: number) => number;

const defaultRng: RngFn = (maxExclusive) => randomInt(maxExclusive);

export interface StandingRow {
  entryId: string;
  displayName: string;
  players: TournamentPlayerRef[];
  played: number;
  wins: number;
  losses: number;
  tablePoints: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  tied: boolean;
  tieResolvedByDraw: boolean;
}

export interface GroupStandingsResult {
  groupId: string;
  groupName: string;
  stage: 'group' | 'final_group';
  rows: StandingRow[];
  allMatchesCompleted: boolean;
  needsTieBreakDraw: boolean;
  unresolvedTieClusters: string[][];
}

export interface PodiumPlace {
  entryId: string;
  displayName: string;
}

export interface SeriesPodium {
  first: PodiumPlace | null;
  second: PodiumPlace | null;
  third: PodiumPlace | null;
}

export interface TournamentPodium {
  ouro?: SeriesPodium;
  prata?: SeriesPodium;
  king?: SeriesPodium;
}

export function shuffleArray<T>(
  items: readonly T[],
  rng: RngFn = defaultRng,
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function evaluateSetWinner(
  set: TournamentSetScore,
  pointsToWin: number,
): 'A' | 'B' | null {
  if (set.scoreA >= pointsToWin && set.scoreA - set.scoreB >= 2) {
    return 'A';
  }
  if (set.scoreB >= pointsToWin && set.scoreB - set.scoreA >= 2) {
    return 'B';
  }
  return null;
}

export function applyPointDelta(
  currentSets: readonly TournamentSetScore[],
  side: 'A' | 'B',
  delta: 1 | -1,
  pointsToWin: number,
  setsToWin: number,
): {
  sets: TournamentSetScore[];
  status: TournamentMatchStatus;
  winnerSide: 'A' | 'B' | null;
} {
  const sets = currentSets.map((s) => ({ scoreA: s.scoreA, scoreB: s.scoreB }));

  const currentCounts = countSetWins(sets, pointsToWin);
  const alreadyCompleted =
    currentCounts.winsA >= setsToWin || currentCounts.winsB >= setsToWin;

  if (delta === 1 && alreadyCompleted) {
    throw new BadRequestException(
      'Este jogo já foi encerrado. Use "-1" para corrigir ou edite pelo placar final.',
    );
  }

  if (sets.length === 0) {
    if (delta === -1) {
      return { sets: [], status: TournamentMatchStatus.PENDING, winnerSide: null };
    }
    sets.push({ scoreA: 0, scoreB: 0 });
  }

  if (delta === -1) {
    let targetSet = sets[sets.length - 1];
    if (targetSet.scoreA === 0 && targetSet.scoreB === 0 && sets.length > 1) {
      sets.pop();
      targetSet = sets[sets.length - 1];
    }
    if (side === 'A') {
      targetSet.scoreA = Math.max(0, targetSet.scoreA - 1);
    } else {
      targetSet.scoreB = Math.max(0, targetSet.scoreB - 1);
    }
  } else {
    let targetSet = sets[sets.length - 1];
    if (evaluateSetWinner(targetSet, pointsToWin) !== null) {
      targetSet = { scoreA: 0, scoreB: 0 };
      sets.push(targetSet);
    }
    if (side === 'A') {
      targetSet.scoreA += 1;
    } else {
      targetSet.scoreB += 1;
    }
  }

  // Collapse trailing empty set if previous set became incomplete after a decrement
  while (sets.length > 1) {
    const last = sets[sets.length - 1];
    const prev = sets[sets.length - 2];
    if (
      last.scoreA === 0 &&
      last.scoreB === 0 &&
      evaluateSetWinner(prev, pointsToWin) === null
    ) {
      sets.pop();
    } else {
      break;
    }
  }

  if (sets.length === 1 && sets[0].scoreA === 0 && sets[0].scoreB === 0) {
    return { sets: [], status: TournamentMatchStatus.PENDING, winnerSide: null };
  }

  const nextCounts = countSetWins(sets, pointsToWin);
  if (nextCounts.winsA >= setsToWin) {
    return { sets, status: TournamentMatchStatus.COMPLETED, winnerSide: 'A' };
  }
  if (nextCounts.winsB >= setsToWin) {
    return { sets, status: TournamentMatchStatus.COMPLETED, winnerSide: 'B' };
  }

  const lastSet = sets[sets.length - 1];
  if (evaluateSetWinner(lastSet, pointsToWin) !== null) {
    sets.push({ scoreA: 0, scoreB: 0 });
  }

  return {
    sets,
    status: TournamentMatchStatus.IN_PROGRESS,
    winnerSide: null,
  };
}

export function validateAndApplyFinalSets(
  inputSets: readonly TournamentSetScore[],
  pointsToWin: number,
  setsToWin: number,
): {
  sets: TournamentSetScore[];
  status: TournamentMatchStatus;
  winnerSide: 'A' | 'B';
} {
  if (!Array.isArray(inputSets) || inputSets.length < setsToWin) {
    throw new BadRequestException(
      `Informe ao menos ${setsToWin} ${setsToWin === 1 ? 'set' : 'sets'} para finalizar o jogo.`,
    );
  }
  const maxSets = setsToWin * 2 - 1;
  if (inputSets.length > maxSets) {
    throw new BadRequestException(
      `O máximo de sets permitidos para vencer ${setsToWin} ${setsToWin === 1 ? 'set' : 'sets'} é ${maxSets}.`,
    );
  }

  const sets: TournamentSetScore[] = [];
  let winsA = 0;
  let winsB = 0;

  for (let i = 0; i < inputSets.length; i += 1) {
    const raw = inputSets[i];
    if (
      !Number.isInteger(raw.scoreA) ||
      !Number.isInteger(raw.scoreB) ||
      raw.scoreA < 0 ||
      raw.scoreB < 0
    ) {
      throw new BadRequestException(
        `Placar inválido no ${i + 1}º set: informe números inteiros não negativos.`,
      );
    }

    if (winsA >= setsToWin || winsB >= setsToWin) {
      throw new BadRequestException(
        `O jogo já havia sido decidido antes do ${i + 1}º set.`,
      );
    }

    const setWinner = evaluateSetWinner(raw, pointsToWin);
    if (!setWinner) {
      throw new BadRequestException(
        `O ${i + 1}º set (${raw.scoreA} x ${raw.scoreB}) não atingiu a condição de vitória: mínimo de ${pointsToWin} pontos com 2 pontos de diferença ("vai a 2").`,
      );
    }

    if (setWinner === 'A') winsA += 1;
    else winsB += 1;

    sets.push({ scoreA: raw.scoreA, scoreB: raw.scoreB });
  }

  if (winsA < setsToWin && winsB < setsToWin) {
    throw new BadRequestException(
      `Nenhum lado atingiu ${setsToWin} ${setsToWin === 1 ? 'set vencido' : 'sets vencidos'}.`,
    );
  }

  return {
    sets,
    status: TournamentMatchStatus.COMPLETED,
    winnerSide: winsA >= setsToWin ? 'A' : 'B',
  };
}

export function computeGroupStandings(
  group: TournamentGroup,
  entries: readonly TournamentEntry[],
  matches: readonly TournamentMatch[],
): GroupStandingsResult {
  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const stats = new Map<
    string,
    {
      played: number;
      wins: number;
      losses: number;
      pointsFor: number;
      pointsAgainst: number;
    }
  >();

  for (const entryId of group.entryIds) {
    stats.set(entryId, {
      played: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
    });
  }

  const groupMatches = matches.filter((m) => m.groupId === group.id);
  const allMatchesCompleted =
    groupMatches.length > 0 &&
    groupMatches.every((m) => m.status === TournamentMatchStatus.COMPLETED);

  for (const match of groupMatches) {
    if (
      match.status !== TournamentMatchStatus.COMPLETED ||
      !match.winnerSide
    ) {
      continue;
    }

    let ptsA = 0;
    let ptsB = 0;
    for (const s of match.sets) {
      ptsA += s.scoreA;
      ptsB += s.scoreB;
    }

    for (const id of match.sideAEntryIds) {
      const st = stats.get(id);
      if (!st) continue;
      st.played += 1;
      st.pointsFor += ptsA;
      st.pointsAgainst += ptsB;
      if (match.winnerSide === 'A') st.wins += 1;
      else st.losses += 1;
    }

    for (const id of match.sideBEntryIds) {
      const st = stats.get(id);
      if (!st) continue;
      st.played += 1;
      st.pointsFor += ptsB;
      st.pointsAgainst += ptsA;
      if (match.winnerSide === 'B') st.wins += 1;
      else st.losses += 1;
    }
  }

  const tieBreakIndex = new Map<string, number>();
  (group.tieBreakOrder ?? []).forEach((id, idx) => tieBreakIndex.set(id, idx));

  const originalIndex = new Map<string, number>();
  group.entryIds.forEach((id, idx) => originalIndex.set(id, idx));

  const baseRows: StandingRow[] = group.entryIds.map((entryId) => {
    const entry = entryMap.get(entryId);
    const st = stats.get(entryId)!;
    return {
      entryId,
      displayName: entry?.displayName ?? 'Participante',
      players: entry?.players ?? [],
      played: st.played,
      wins: st.wins,
      losses: st.losses,
      tablePoints: st.wins * 2 + st.losses,
      pointsFor: st.pointsFor,
      pointsAgainst: st.pointsAgainst,
      pointDiff: st.pointsFor - st.pointsAgainst,
      tied: false,
      tieResolvedByDraw: false,
    };
  });

  // Detect exact ties on (wins, pointDiff, pointsFor)
  const clusterMap = new Map<string, string[]>();
  for (const row of baseRows) {
    const key = `${row.wins}|${row.pointDiff}|${row.pointsFor}`;
    const list = clusterMap.get(key) ?? [];
    list.push(row.entryId);
    clusterMap.set(key, list);
  }

  const unresolvedTieClusters: string[][] = [];
  const resolvedEntryIds = new Set<string>();
  const unresolvedEntryIds = new Set<string>();

  for (const clusterIds of clusterMap.values()) {
    if (clusterIds.length < 2) continue;
    const isResolvedByDraw =
      allMatchesCompleted &&
      clusterIds.every((id) => tieBreakIndex.has(id));

    if (isResolvedByDraw) {
      for (const id of clusterIds) resolvedEntryIds.add(id);
    } else {
      for (const id of clusterIds) unresolvedEntryIds.add(id);
      if (allMatchesCompleted) {
        unresolvedTieClusters.push(clusterIds);
      }
    }
  }

  const rows = baseRows
    .map((row) => ({
      ...row,
      tied: unresolvedEntryIds.has(row.entryId) || resolvedEntryIds.has(row.entryId),
      tieResolvedByDraw: resolvedEntryIds.has(row.entryId),
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
      if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;

      const idxA = tieBreakIndex.get(a.entryId);
      const idxB = tieBreakIndex.get(b.entryId);
      if (idxA !== undefined && idxB !== undefined && idxA !== idxB) {
        return idxA - idxB;
      }

      return (
        (originalIndex.get(a.entryId) ?? 0) -
        (originalIndex.get(b.entryId) ?? 0)
      );
    });

  return {
    groupId: group.id,
    groupName: group.name,
    stage: group.stage,
    rows,
    allMatchesCompleted,
    needsTieBreakDraw: allMatchesCompleted && unresolvedTieClusters.length > 0,
    unresolvedTieClusters,
  };
}

export function resolveGroupTieBreak(
  standings: GroupStandingsResult,
  rng: RngFn = defaultRng,
): string[] {
  if (!standings.allMatchesCompleted) {
    throw new BadRequestException(
      'Conclua todos os jogos do grupo antes de sortear o desempate.',
    );
  }
  if (standings.unresolvedTieClusters.length === 0) {
    throw new BadRequestException('Este grupo não possui empate pendente.');
  }

  const ordered: string[] = [];
  const rows = standings.rows;
  let i = 0;
  while (i < rows.length) {
    const key = `${rows[i].wins}|${rows[i].pointDiff}|${rows[i].pointsFor}`;
    const cluster: string[] = [rows[i].entryId];
    let j = i + 1;
    while (
      j < rows.length &&
      `${rows[j].wins}|${rows[j].pointDiff}|${rows[j].pointsFor}` === key
    ) {
      cluster.push(rows[j].entryId);
      j += 1;
    }

    if (cluster.length > 1) {
      ordered.push(...shuffleArray(cluster, rng));
    } else {
      ordered.push(cluster[0]);
    }
    i = j;
  }

  return ordered;
}

export function generateDoublesGroupStage(
  entries: readonly TournamentEntry[],
  rng: RngFn = defaultRng,
): {
  groups: TournamentGroup[];
  matches: TournamentMatch[];
  status: TournamentStatus;
} {
  if (entries.length < 4) {
    throw new BadRequestException(
      'São necessárias pelo menos 4 duplas inscritas para sortear os grupos.',
    );
  }

  const shuffled = shuffleArray(entries, rng);
  const groupCount =
    shuffled.length >= 12 ? 4 : shuffled.length >= 6 ? 2 : 1;
  const labels = ['A', 'B', 'C', 'D'].slice(0, groupCount);

  const buckets: string[][] = labels.map(() => []);
  shuffled.forEach((entry, idx) => {
    buckets[idx % groupCount].push(entry.id);
  });

  const groups: TournamentGroup[] = labels.map((letter, idx) => ({
    id: `group-${letter}`,
    name: `Grupo ${letter}`,
    stage: 'group',
    entryIds: buckets[idx],
    tieBreakOrder: [],
  }));

  const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));
  const groupMatchSeq = new Map(groups.map((g) => [g.id, 0]));
  const turns = scheduleDoublesTwoCourts(groups);
  const matches: TournamentMatch[] = [];

  turns.forEach((turn, turnIdx) => {
    const slot = turnIdx + 1;
    turn.forEach((item, idxInTurn) => {
      const seq = (groupMatchSeq.get(item.groupId) ?? 0) + 1;
      groupMatchSeq.set(item.groupId, seq);
      const groupName = groupNameMap.get(item.groupId) ?? item.groupId;

      matches.push({
        id: `${item.groupId}-m-${seq}`,
        stage: 'group',
        series: null,
        round: TournamentMatchRound.GROUP,
        groupId: item.groupId,
        matchNumber: matches.length + 1,
        courtNumber: idxInTurn + 1,
        scheduleSlot: slot,
        label: `${groupName} · Jogo ${seq}`,
        sideAEntryIds: [item.teams[0]],
        sideBEntryIds: [item.teams[1]],
        isBye: false,
        sets: [],
        status: TournamentMatchStatus.PENDING,
        winnerSide: null,
        nextMatchId: null,
        nextMatchSlot: null,
        loserNextMatchId: null,
        loserNextMatchSlot: null,
      });
    });
  });

  return { groups, matches, status: TournamentStatus.GROUPS };
}

export function generateDoublesKnockout(
  groups: readonly TournamentGroup[],
  entries: readonly TournamentEntry[],
  groupMatches: readonly TournamentMatch[],
  rng: RngFn = defaultRng,
): {
  matches: TournamentMatch[];
  status: TournamentStatus;
} {
  if (groups.length === 0) {
    throw new BadRequestException('Sorteie os grupos antes de gerar o mata-mata.');
  }

  const groupStandings = groups.map((g) =>
    computeGroupStandings(g, entries, groupMatches),
  );

  for (const gs of groupStandings) {
    if (!gs.allMatchesCompleted) {
      throw new BadRequestException(
        `Conclua todos os jogos do ${gs.groupName} antes de sortear o mata-mata.`,
      );
    }
    if (gs.needsTieBreakDraw) {
      throw new BadRequestException(
        `Há empate pendente no ${gs.groupName}. Realize o sorteio de desempate antes de gerar o mata-mata.`,
      );
    }
  }

  const matches: TournamentMatch[] = [];
  const initialMatchNum =
    groupMatches.reduce((max, m) => Math.max(max, m.matchNumber), 0) + 1;
  let nextMatchNum = initialMatchNum;

  const allocNum = () => nextMatchNum++;

  if (groups.length === 4) {
    // Top 2 of each group -> Ouro (8 teams); 3rd & 4th -> Prata (4..8 teams)
    const ouroPot1 = groupStandings.map((gs) => ({
      entryId: gs.rows[0].entryId,
      groupId: gs.groupId,
      row: gs.rows[0],
    }));
    const ouroPot2 = groupStandings.map((gs) => ({
      entryId: gs.rows[1].entryId,
      groupId: gs.groupId,
      row: gs.rows[1],
    }));

    const ouroPairs = pairPotsAvoidingSameGroup(ouroPot1, ouroPot2, rng);
    matches.push(
      ...build8Bracket(
        TournamentSeries.OURO,
        'Série Ouro',
        ouroPairs,
        allocNum,
      ),
    );

    const prataPot1 = groupStandings
      .map((gs) =>
        gs.rows[2]
          ? { entryId: gs.rows[2].entryId, groupId: gs.groupId, row: gs.rows[2] }
          : null,
      )
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const prataPot2 = groupStandings
      .map((gs) =>
        gs.rows[3]
          ? { entryId: gs.rows[3].entryId, groupId: gs.groupId, row: gs.rows[3] }
          : null,
      )
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (prataPot1.length >= 2) {
      const prataCount = prataPot1.length + prataPot2.length;
      if (prataCount <= 4) {
        // 4 teams -> Semis directly
        const ordered = [
          ...sortSeeded(prataPot1),
          ...sortSeeded(prataPot2),
        ];
        const sfPairs: Array<[string, string | null]> =
          ordered.length === 4
            ? [
                [ordered[0].entryId, ordered[3].entryId],
                [ordered[1].entryId, ordered[2].entryId],
              ]
            : ordered.length === 3
              ? [
                  [ordered[0].entryId, null],
                  [ordered[1].entryId, ordered[2].entryId],
                ]
              : [[ordered[0].entryId, ordered[1].entryId]];

        matches.push(
          ...buildSmallBracket(
            TournamentSeries.PRATA,
            'Série Prata',
            sfPairs,
            allocNum,
          ),
        );
      } else {
        // 5..8 teams in Prata -> QF with automatic BYEs for best 3rd places
        const sortedPot1 = sortSeeded(prataPot1);
        const prataPairs = pairPotsWithByes(sortedPot1, prataPot2, rng);
        matches.push(
          ...build8Bracket(
            TournamentSeries.PRATA,
            'Série Prata',
            prataPairs,
            allocNum,
          ),
        );
      }
    }
  } else if (groups.length === 2) {
    // 2 groups: Top 2 -> Ouro SF (1A vs 2B, 1B vs 2A); rest -> Prata
    const [gA, gB] = groupStandings;
    matches.push(
      ...buildSmallBracket(
        TournamentSeries.OURO,
        'Série Ouro',
        [
          [gA.rows[0].entryId, gB.rows[1].entryId],
          [gB.rows[0].entryId, gA.rows[1].entryId],
        ],
        allocNum,
      ),
    );

    const prataRemaining = sortSeeded([
      ...gA.rows.slice(2).map((row) => ({
        entryId: row.entryId,
        groupId: gA.groupId,
        row,
      })),
      ...gB.rows.slice(2).map((row) => ({
        entryId: row.entryId,
        groupId: gB.groupId,
        row,
      })),
    ]);

    if (prataRemaining.length >= 2) {
      if (prataRemaining.length <= 4) {
        const sfPairs: Array<[string, string | null]> =
          prataRemaining.length === 4
            ? [
                [prataRemaining[0].entryId, prataRemaining[3].entryId],
                [prataRemaining[1].entryId, prataRemaining[2].entryId],
              ]
            : prataRemaining.length === 3
              ? [
                  [prataRemaining[0].entryId, null],
                  [prataRemaining[1].entryId, prataRemaining[2].entryId],
                ]
              : [[prataRemaining[0].entryId, prataRemaining[1].entryId]];

        matches.push(
          ...buildSmallBracket(
            TournamentSeries.PRATA,
            'Série Prata',
            sfPairs,
            allocNum,
          ),
        );
      } else {
        const pot1 = prataRemaining.slice(0, 4);
        const pot2 = prataRemaining.slice(4);
        const pairs = pairPotsWithByes(pot1, pot2, rng);
        matches.push(
          ...build8Bracket(
            TournamentSeries.PRATA,
            'Série Prata',
            pairs,
            allocNum,
          ),
        );
      }
    }
  } else {
    // 1 group (4..5 teams) -> Top 4 Ouro SF (1 vs 4, 2 vs 3)
    const [gA] = groupStandings;
    matches.push(
      ...buildSmallBracket(
        TournamentSeries.OURO,
        'Série Ouro',
        [
          [gA.rows[0].entryId, gA.rows[3].entryId],
          [gA.rows[1].entryId, gA.rows[2].entryId],
        ],
        allocNum,
      ),
    );
  }

  return {
    matches: orderKnockoutMatches(matches, initialMatchNum),
    status: TournamentStatus.KNOCKOUT,
  };
}

export function generateKingOfBeachGroupStage(
  entries: readonly TournamentEntry[],
  rng: RngFn = defaultRng,
): {
  groups: TournamentGroup[];
  matches: TournamentMatch[];
  status: TournamentStatus;
} {
  if (entries.length < 4 || entries.length > 8) {
    throw new BadRequestException(
      'O Rei da Praia aceita entre 4 e 8 participantes inscritos.',
    );
  }

  const shuffled = shuffleArray(entries, rng);

  if (shuffled.length === 4) {
    const ids = shuffled.map((e) => e.id);
    const group: TournamentGroup = {
      id: 'FINAL',
      name: 'Fase Final',
      stage: 'final_group',
      entryIds: ids,
      tieBreakOrder: [],
    };
    const matches = buildKob4PlayerMatches(group, 1);
    return {
      groups: [group],
      matches,
      status: TournamentStatus.FINAL_GROUP,
    };
  }

  if (shuffled.length === 8) {
    const groupAIds = shuffled.slice(0, 4).map((e) => e.id);
    const groupBIds = shuffled.slice(4, 8).map((e) => e.id);
    const groupA: TournamentGroup = {
      id: 'group-A',
      name: 'Grupo A',
      stage: 'group',
      entryIds: groupAIds,
      tieBreakOrder: [],
    };
    const groupB: TournamentGroup = {
      id: 'group-B',
      name: 'Grupo B',
      stage: 'group',
      entryIds: groupBIds,
      tieBreakOrder: [],
    };
    const matchesA = buildKob4PlayerMatches(groupA, 1, 1);
    const matchesB = buildKob4PlayerMatches(groupB, 1, 2);
    const matches: TournamentMatch[] = [];
    for (let r = 0; r < matchesA.length; r += 1) {
      matchesA[r].matchNumber = matches.length + 1;
      matches.push(matchesA[r]);
      matchesB[r].matchNumber = matches.length + 1;
      matches.push(matchesB[r]);
    }
    return {
      groups: [groupA, groupB],
      matches,
      status: TournamentStatus.GROUPS,
    };
  }

  // 5, 6 or 7 players -> 1 balanced group (4 matches per player, distinct partners)
  const ids = shuffled.map((e) => e.id);
  const group: TournamentGroup = {
    id: 'group-A',
    name: 'Grupo Único',
    stage: 'group',
    entryIds: ids,
    tieBreakOrder: [],
  };

  const schedules: Record<number, Array<[number, number, number, number]>> = {
    5: [
      [0, 1, 2, 3],
      [0, 2, 1, 4],
      [0, 3, 2, 4],
      [0, 4, 1, 3],
      [1, 2, 3, 4],
    ],
    6: [
      [2, 3, 4, 5],
      [0, 4, 1, 5],
      [0, 2, 1, 3],
      [2, 4, 3, 5],
      [0, 5, 1, 4],
      [0, 3, 1, 2],
    ],
    7: [
      [0, 1, 2, 3],
      [0, 4, 5, 6],
      [1, 2, 3, 4],
      [0, 6, 1, 5],
      [2, 4, 3, 5],
      [0, 2, 1, 6],
      [3, 6, 4, 5],
    ],
  };

  const pattern = schedules[ids.length];
  const matches: TournamentMatch[] = pattern.map(([a1, a2, b1, b2], idx) => ({
    id: `group-A-m-${idx + 1}`,
    stage: 'group',
    series: null,
    round: TournamentMatchRound.GROUP,
    groupId: 'group-A',
    matchNumber: idx + 1,
    courtNumber: 1,
    scheduleSlot: idx + 1,
    label: `Grupo Único · Rodada ${idx + 1}`,
    sideAEntryIds: [ids[a1], ids[a2]],
    sideBEntryIds: [ids[b1], ids[b2]],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
  }));

  return {
    groups: [group],
    matches,
    status: TournamentStatus.GROUPS,
  };
}

export function generateKingOfBeachFinalStage(
  groups: readonly TournamentGroup[],
  entries: readonly TournamentEntry[],
  groupMatches: readonly TournamentMatch[],
  rng: RngFn = defaultRng,
): {
  finalGroup: TournamentGroup;
  finalMatches: TournamentMatch[];
  status: TournamentStatus;
} {
  const firstPhaseGroups = groups.filter((g) => g.stage === 'group');
  if (firstPhaseGroups.length === 0) {
    throw new BadRequestException(
      'Sorteie a 1ª fase antes de gerar o grupo final do Rei da Praia.',
    );
  }

  const standings = firstPhaseGroups.map((g) =>
    computeGroupStandings(g, entries, groupMatches),
  );

  for (const gs of standings) {
    if (!gs.allMatchesCompleted) {
      throw new BadRequestException(
        `Conclua todos os jogos do ${gs.groupName} antes de sortear a Fase Final.`,
      );
    }
    if (gs.needsTieBreakDraw) {
      throw new BadRequestException(
        `Há empate pendente no ${gs.groupName}. Realize o sorteio de desempate antes da Fase Final.`,
      );
    }
  }

  const finalistIds =
    firstPhaseGroups.length === 2
      ? [
          standings[0].rows[0].entryId,
          standings[0].rows[1].entryId,
          standings[1].rows[0].entryId,
          standings[1].rows[1].entryId,
        ]
      : standings[0].rows.slice(0, 4).map((r) => r.entryId);

  const shuffledFinalists = shuffleArray(finalistIds, rng);

  const finalGroup: TournamentGroup = {
    id: 'FINAL',
    name: 'Fase Final',
    stage: 'final_group',
    entryIds: shuffledFinalists,
    tieBreakOrder: [],
  };

  const nextNum =
    groupMatches.reduce((max, m) => Math.max(max, m.matchNumber), 0) + 1;

  const finalMatches = buildKob4PlayerMatches(finalGroup, nextNum);

  return {
    finalGroup,
    finalMatches,
    status: TournamentStatus.FINAL_GROUP,
  };
}

export function propagateKnockoutResult(
  allMatches: readonly TournamentMatch[],
  updatedMatch: TournamentMatch,
): TournamentMatch[] {
  const cloned: TournamentMatch[] = allMatches.map((m) => ({
    id: m.id,
    stage: m.stage,
    series: m.series,
    round: m.round,
    groupId: m.groupId,
    matchNumber: m.matchNumber,
    courtNumber: m.courtNumber ?? null,
    scheduleSlot: m.scheduleSlot ?? null,
    label: m.label,
    sideAEntryIds: [...m.sideAEntryIds],
    sideBEntryIds: [...m.sideBEntryIds],
    isBye: m.isBye,
    sets: m.sets.map((s) => ({ scoreA: s.scoreA, scoreB: s.scoreB })),
    status: m.status,
    winnerSide: m.winnerSide,
    nextMatchId: m.nextMatchId,
    nextMatchSlot: m.nextMatchSlot,
    loserNextMatchId: m.loserNextMatchId,
    loserNextMatchSlot: m.loserNextMatchSlot,
  }));

  const current = cloned.find((m) => m.id === updatedMatch.id);
  if (!current) return cloned;

  const winnerIds =
    current.winnerSide === 'A'
      ? [...current.sideAEntryIds]
      : current.winnerSide === 'B'
        ? [...current.sideBEntryIds]
        : [];

  const loserIds =
    current.winnerSide === 'A'
      ? [...current.sideBEntryIds]
      : current.winnerSide === 'B'
        ? [...current.sideAEntryIds]
        : [];

  const updateTarget = (
    targetId: string | null,
    slot: 'A' | 'B' | null,
    entryIds: string[],
  ) => {
    if (!targetId || !slot) return;
    const target = cloned.find((m) => m.id === targetId);
    if (!target) return;

    const currentSlotIds =
      slot === 'A' ? target.sideAEntryIds : target.sideBEntryIds;
    const changed =
      currentSlotIds.length !== entryIds.length ||
      currentSlotIds.some((id, idx) => id !== entryIds[idx]);

    if (
      changed &&
      (target.status !== TournamentMatchStatus.PENDING ||
        target.sets.length > 0)
    ) {
      throw new BadRequestException(
        `Não é possível alterar este resultado porque o jogo seguinte ("${target.label}") já possui placar lançado. Zere o placar do jogo seguinte primeiro.`,
      );
    }

    if (slot === 'A') {
      target.sideAEntryIds = entryIds;
    } else {
      target.sideBEntryIds = entryIds;
    }
  };

  updateTarget(current.nextMatchId, current.nextMatchSlot, winnerIds);
  updateTarget(current.loserNextMatchId, current.loserNextMatchSlot, loserIds);

  return cloned;
}

export function computePodium(
  format: TournamentFormat,
  status: TournamentStatus,
  entries: readonly TournamentEntry[],
  matches: readonly TournamentMatch[],
  standingsByGroup: readonly GroupStandingsResult[],
): TournamentPodium {
  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const toPlace = (entryId?: string | null): PodiumPlace | null => {
    if (!entryId) return null;
    const found = entryMap.get(entryId);
    return found ? { entryId: found.id, displayName: found.displayName } : null;
  };

  if (format === TournamentFormat.KING_OF_THE_BEACH) {
    const finalStandings = standingsByGroup.find(
      (gs) => gs.stage === 'final_group',
    );
    if (
      !finalStandings ||
      !finalStandings.allMatchesCompleted ||
      finalStandings.needsTieBreakDraw
    ) {
      return {};
    }
    return {
      king: {
        first: toPlace(finalStandings.rows[0]?.entryId),
        second: toPlace(finalStandings.rows[1]?.entryId),
        third: toPlace(finalStandings.rows[2]?.entryId),
      },
    };
  }

  if (
    status !== TournamentStatus.KNOCKOUT &&
    status !== TournamentStatus.COMPLETED
  ) {
    return {};
  }

  const getSeriesPodium = (series: TournamentSeries): SeriesPodium | undefined => {
    const finalMatch = matches.find(
      (m) =>
        m.stage === 'knockout' &&
        m.series === series &&
        m.round === TournamentMatchRound.FINAL,
    );
    const thirdMatch = matches.find(
      (m) =>
        m.stage === 'knockout' &&
        m.series === series &&
        m.round === TournamentMatchRound.THIRD_PLACE,
    );
    if (!finalMatch && !thirdMatch) return undefined;

    let first: PodiumPlace | null = null;
    let second: PodiumPlace | null = null;
    if (
      finalMatch?.status === TournamentMatchStatus.COMPLETED &&
      finalMatch.winnerSide
    ) {
      first = toPlace(
        finalMatch.winnerSide === 'A'
          ? finalMatch.sideAEntryIds[0]
          : finalMatch.sideBEntryIds[0],
      );
      second = toPlace(
        finalMatch.winnerSide === 'A'
          ? finalMatch.sideBEntryIds[0]
          : finalMatch.sideAEntryIds[0],
      );
    }

    let third: PodiumPlace | null = null;
    if (
      thirdMatch?.status === TournamentMatchStatus.COMPLETED &&
      thirdMatch.winnerSide
    ) {
      third = toPlace(
        thirdMatch.winnerSide === 'A'
          ? thirdMatch.sideAEntryIds[0]
          : thirdMatch.sideBEntryIds[0],
      );
    }

    return { first, second, third };
  };

  const ouro = getSeriesPodium(TournamentSeries.OURO);
  const prata = getSeriesPodium(TournamentSeries.PRATA);

  return {
    ...(ouro ? { ouro } : {}),
    ...(prata ? { prata } : {}),
  };
}

export function isCategoryReadyToComplete(
  format: TournamentFormat,
  status: TournamentStatus,
  matches: readonly TournamentMatch[],
  standingsByGroup: readonly GroupStandingsResult[],
): boolean {
  if (format === TournamentFormat.KING_OF_THE_BEACH) {
    if (
      status !== TournamentStatus.FINAL_GROUP &&
      status !== TournamentStatus.COMPLETED
    ) {
      return false;
    }
    const finalStandings = standingsByGroup.find(
      (gs) => gs.stage === 'final_group',
    );
    return Boolean(
      finalStandings &&
        finalStandings.allMatchesCompleted &&
        !finalStandings.needsTieBreakDraw,
    );
  }

  if (
    status !== TournamentStatus.KNOCKOUT &&
    status !== TournamentStatus.COMPLETED
  ) {
    return false;
  }

  const knockoutMatches = matches.filter((m) => m.stage === 'knockout');
  return (
    knockoutMatches.length > 0 &&
    knockoutMatches.every((m) => m.status === TournamentMatchStatus.COMPLETED)
  );
}

// --- Internal helpers ---

function countSetWins(
  sets: readonly TournamentSetScore[],
  pointsToWin: number,
): { winsA: number; winsB: number } {
  let winsA = 0;
  let winsB = 0;
  for (const s of sets) {
    const w = evaluateSetWinner(s, pointsToWin);
    if (w === 'A') winsA += 1;
    else if (w === 'B') winsB += 1;
  }
  return { winsA, winsB };
}

function buildGroupRounds(
  ids: readonly string[],
): Array<Array<[string, string]>> {
  if (ids.length < 2) return [];
  const list = [...ids];
  if (list.length % 2 === 1) {
    list.push('__BYE__');
  }
  const n = list.length;
  const rounds: Array<Array<[string, string]>> = [];
  const rot = list.slice(1);

  for (let round = 0; round < n - 1; round += 1) {
    const ring = [list[0], ...rot];
    const roundPairs: Array<[string, string]> = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = ring[i];
      const b = ring[n - 1 - i];
      if (a !== '__BYE__' && b !== '__BYE__') {
        roundPairs.push([a, b]);
      }
    }
    rounds.push(roundPairs);
    rot.unshift(rot.pop()!);
  }
  return rounds;
}

interface ScheduledGroupPair {
  groupId: string;
  groupSize: number;
  round: number;
  teams: [string, string];
  used: boolean;
}

interface TwoCourtTurnEval {
  streak3: number;
  consecTurns: number;
  maxTurnStreak: number;
  soloTurns: number;
  sameGroupTurns: number;
  totalTurns: number;
}

function countSetOverlap(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): number {
  let count = 0;
  for (const id of a) {
    if (b.has(id)) count += 1;
  }
  return count;
}

function evaluateTwoCourtTurns(
  turns: ReadonlyArray<readonly ScheduledGroupPair[]>,
): TwoCourtTurnEval {
  let streak3 = 0;
  let consecTurns = 0;
  let sameGroupTurns = 0;
  let soloTurns = 0;
  let maxTurnStreak = 0;
  const streak = new Map<string, number>();

  for (let t = 0; t < turns.length; t += 1) {
    const turn = turns[t];
    if (turn.length === 1) soloTurns += 1;
    if (turn.length === 2 && turn[0].groupId === turn[1].groupId) {
      sameGroupTurns += 1;
    }

    const cur = new Set<string>();
    for (const m of turn) {
      cur.add(m.teams[0]);
      cur.add(m.teams[1]);
    }

    const prev = new Set<string>();
    if (t > 0) {
      for (const m of turns[t - 1]) {
        prev.add(m.teams[0]);
        prev.add(m.teams[1]);
      }
    }

    const prev2 = new Set<string>();
    if (t > 1) {
      for (const m of turns[t - 2]) {
        prev2.add(m.teams[0]);
        prev2.add(m.teams[1]);
      }
    }

    for (const id of cur) {
      if (prev.has(id)) consecTurns += 1;
      if (prev.has(id) && prev2.has(id)) streak3 += 1;
      const nextStreak = prev.has(id) ? (streak.get(id) ?? 1) + 1 : 1;
      streak.set(id, nextStreak);
      if (nextStreak > maxTurnStreak) maxTurnStreak = nextStreak;
    }
    for (const id of streak.keys()) {
      if (!cur.has(id)) streak.set(id, 0);
    }
  }

  return {
    streak3,
    consecTurns,
    maxTurnStreak,
    soloTurns,
    sameGroupTurns,
    totalTurns: turns.length,
  };
}

function runGreedyTwoCourts(
  groups: readonly TournamentGroup[],
  options: { preferCrossFirst: boolean; sameGroupWeight: number },
): ScheduledGroupPair[][] {
  const { preferCrossFirst, sameGroupWeight } = options;
  const allMatches: ScheduledGroupPair[] = [];

  for (const g of groups) {
    const rounds = buildGroupRounds(g.entryIds);
    rounds.forEach((pairs, roundIdx) => {
      for (const pair of pairs) {
        allMatches.push({
          groupId: g.id,
          groupSize: g.entryIds.length,
          round: roundIdx,
          teams: pair,
          used: false,
        });
      }
    });
  }

  const groupTotal = new Map<string, number>(
    groups.map((g) => [g.id, (g.entryIds.length * (g.entryIds.length - 1)) / 2]),
  );
  const groupUsed = new Map<string, number>(groups.map((g) => [g.id, 0]));
  const playCount = new Map<string, number>();
  const lastTurn = new Map<string, number>();
  const b2bCount = new Map<string, number>();

  for (const g of groups) {
    for (const id of g.entryIds) {
      playCount.set(id, 0);
      lastTurn.set(id, -999);
      b2bCount.set(id, 0);
    }
  }

  const turns: ScheduledGroupPair[][] = [];

  while (true) {
    const rem = allMatches.filter((m) => !m.used);
    if (rem.length === 0) break;

    const turnIdx = turns.length;
    const prevTeams = new Set<string>();
    if (turnIdx > 0) {
      for (const m of turns[turnIdx - 1]) {
        prevTeams.add(m.teams[0]);
        prevTeams.add(m.teams[1]);
      }
    }
    const prev2Teams = new Set<string>();
    if (turnIdx > 1) {
      for (const m of turns[turnIdx - 2]) {
        prev2Teams.add(m.teams[0]);
        prev2Teams.add(m.teams[1]);
      }
    }

    const minRoundByGroup = new Map<string, number>();
    for (const m of rem) {
      const cur = minRoundByGroup.get(m.groupId);
      if (cur === undefined || m.round < cur) {
        minRoundByGroup.set(m.groupId, m.round);
      }
    }

    const countMinRoundByGroup = new Map<string, number>();
    for (const m of rem) {
      if (m.round === minRoundByGroup.get(m.groupId)) {
        countMinRoundByGroup.set(
          m.groupId,
          (countMinRoundByGroup.get(m.groupId) ?? 0) + 1,
        );
      }
    }

    const active = rem.filter((m) => {
      const minR = minRoundByGroup.get(m.groupId) ?? 0;
      return (
        m.round === minR ||
        (m.round === minR + 1 && (countMinRoundByGroup.get(m.groupId) ?? 0) < 2)
      );
    });

    const pairCandidates: ScheduledGroupPair[][] = [];
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const m1 = active[i];
        const m2 = active[j];
        if (m2.teams.includes(m1.teams[0]) || m2.teams.includes(m1.teams[1])) {
          continue;
        }
        pairCandidates.push([m1, m2]);
      }
    }
    if (pairCandidates.length === 0 && rem.length >= 2) {
      for (let i = 0; i < rem.length; i += 1) {
        for (let j = i + 1; j < rem.length; j += 1) {
          const m1 = rem[i];
          const m2 = rem[j];
          if (m2.teams.includes(m1.teams[0]) || m2.teams.includes(m1.teams[1])) {
            continue;
          }
          pairCandidates.push([m1, m2]);
        }
      }
    }

    const candidates: ScheduledGroupPair[][] =
      pairCandidates.length > 0 ? pairCandidates : rem.map((m) => [m]);

    const groupHasPair = new Map<string, boolean>();
    for (const g of groups) {
      const gm = rem.filter((m) => m.groupId === g.id);
      let has = false;
      for (let i = 0; i < gm.length && !has; i += 1) {
        for (let j = i + 1; j < gm.length; j += 1) {
          if (
            !gm[j].teams.includes(gm[i].teams[0]) &&
            !gm[j].teams.includes(gm[i].teams[1])
          ) {
            has = true;
            break;
          }
        }
      }
      groupHasPair.set(g.id, has);
    }

    let bestCand = candidates[0];
    let bestScore = Infinity;

    for (const cand of candidates) {
      const candTeams = new Set<string>();
      for (const m of cand) {
        candTeams.add(m.teams[0]);
        candTeams.add(m.teams[1]);
      }

      const ov1 = countSetOverlap(prevTeams, candTeams);
      let streak3 = 0;
      let b2bSum = 0;
      let maxPlayed = 0;
      let recency = 0;

      for (const id of candTeams) {
        if (prevTeams.has(id)) {
          if (prev2Teams.has(id)) streak3 += 1;
          b2bSum += b2bCount.get(id) ?? 0;
        }
        const played = playCount.get(id) ?? 0;
        if (played > maxPlayed) maxPlayed = played;
        recency += 1 / (turnIdx - (lastTurn.get(id) ?? -999) + 1);
      }

      const isSameGroup =
        cand.length === 2 && cand[0].groupId === cand[1].groupId;
      const isSameRound = isSameGroup && cand[0].round === cand[1].round;

      const candCountByGroup = new Map<string, number>();
      for (const m of cand) {
        candCountByGroup.set(
          m.groupId,
          (candCountByGroup.get(m.groupId) ?? 0) + 1,
        );
      }

      const remAfterMatches = rem.length - cand.length;
      const remAfterTurns = Math.ceil(remAfterMatches / 2);

      let forcedRisk = 0;
      for (const g of groups) {
        const gTotal = groupTotal.get(g.id) ?? 0;
        const gUsed = groupUsed.get(g.id) ?? 0;
        const gRem = gTotal - gUsed - (candCountByGroup.get(g.id) ?? 0);
        if (gRem <= 0) continue;
        const gMinTurns =
          g.entryIds.length === 3 ? gRem : Math.ceil(gRem / 2);
        const maxNoConflictTurns = candCountByGroup.has(g.id)
          ? Math.floor(remAfterTurns / 2)
          : Math.ceil(remAfterTurns / 2);
        if (gMinTurns > maxNoConflictTurns) {
          forcedRisk += gMinTurns - maxNoConflictTurns;
        }
      }

      let nextDeadEnd = 0;
      if (remAfterMatches >= 2) {
        const pool = remAfterMatches <= 20 ? rem : active;
        let foundDisjoint = false;
        for (let i = 0; i < pool.length && !foundDisjoint; i += 1) {
          const a = pool[i];
          if (cand.includes(a) || a.teams.some((t) => candTeams.has(t))) {
            continue;
          }
          for (let j = i + 1; j < pool.length; j += 1) {
            const b = pool[j];
            if (cand.includes(b) || b.teams.some((t) => candTeams.has(t))) {
              continue;
            }
            if (
              b.teams.includes(a.teams[0]) ||
              b.teams.includes(a.teams[1])
            ) {
              continue;
            }
            foundDisjoint = true;
            break;
          }
        }
        if (!foundDisjoint) nextDeadEnd = 1;
      } else if (remAfterMatches === 1) {
        const lastM = rem.find((m) => !cand.includes(m));
        if (lastM && lastM.teams.some((t) => candTeams.has(t))) {
          nextDeadEnd = 1;
        }
      }

      let splitsPairable = 0;
      if (cand.length === 2 && !isSameGroup) {
        if (groupHasPair.get(cand[0].groupId)) splitsPairable += 1;
        if (groupHasPair.get(cand[1].groupId)) splitsPairable += 1;
      }

      let progressSum = 0;
      let maxProgress = 0;
      let roundGapSum = 0;
      for (const m of cand) {
        const p = (groupUsed.get(m.groupId) ?? 0) / (groupTotal.get(m.groupId) ?? 1);
        progressSum += p;
        if (p > maxProgress) maxProgress = p;
        roundGapSum += m.round - (minRoundByGroup.get(m.groupId) ?? 0);
      }
      const avgProgress = progressSum / cand.length;
      const firstTurnBias =
        turnIdx === 0 && preferCrossFirst ? (isSameGroup ? 2e4 : 0) : 0;

      const score =
        streak3 * 1e11 +
        ov1 * 1e9 +
        forcedRisk * 1e7 +
        nextDeadEnd * 5e6 +
        b2bSum * 1e6 +
        maxProgress * 1e5 +
        avgProgress * 5e4 +
        (isSameGroup ? 0 : 1) * sameGroupWeight +
        firstTurnBias +
        splitsPairable * (sameGroupWeight / 2) +
        (isSameGroup && !isSameRound ? 1 : 0) * 1e3 +
        roundGapSum * 200 +
        maxPlayed * 10 +
        recency;

      if (score < bestScore) {
        bestScore = score;
        bestCand = cand;
      }
    }

    if (
      bestCand.length === 2 &&
      bestCand[0].groupId > bestCand[1].groupId
    ) {
      bestCand = [bestCand[1], bestCand[0]];
    }

    for (const m of bestCand) {
      m.used = true;
      groupUsed.set(m.groupId, (groupUsed.get(m.groupId) ?? 0) + 1);
      for (const id of m.teams) {
        if (prevTeams.has(id)) {
          b2bCount.set(id, (b2bCount.get(id) ?? 0) + 1);
        }
        playCount.set(id, (playCount.get(id) ?? 0) + 1);
        lastTurn.set(id, turnIdx);
      }
    }
    turns.push(bestCand);
  }

  return turns;
}

function scheduleDoublesTwoCourts(
  groups: readonly TournamentGroup[],
): ScheduledGroupPair[][] {
  const configs = [
    { preferCrossFirst: false, sameGroupWeight: 1e4 },
    { preferCrossFirst: true, sameGroupWeight: 1e4 },
    { preferCrossFirst: false, sameGroupWeight: 2e3 },
  ];

  let bestTurns: ScheduledGroupPair[][] = [];
  let bestEval: TwoCourtTurnEval | null = null;

  for (const cfg of configs) {
    const turns = runGreedyTwoCourts(groups, cfg);
    const ev = evaluateTwoCourtTurns(turns);
    if (
      !bestEval ||
      ev.streak3 < bestEval.streak3 ||
      (ev.streak3 === bestEval.streak3 &&
        ev.consecTurns < bestEval.consecTurns) ||
      (ev.streak3 === bestEval.streak3 &&
        ev.consecTurns === bestEval.consecTurns &&
        ev.soloTurns < bestEval.soloTurns) ||
      (ev.streak3 === bestEval.streak3 &&
        ev.consecTurns === bestEval.consecTurns &&
        ev.soloTurns === bestEval.soloTurns &&
        ev.sameGroupTurns > bestEval.sameGroupTurns)
    ) {
      bestTurns = turns;
      bestEval = ev;
    }
  }

  return bestTurns;
}

interface SeededRef {
  entryId: string;
  groupId: string;
  row: StandingRow;
}

function sortSeeded(items: readonly SeededRef[]): SeededRef[] {
  return [...items].sort((a, b) => {
    if (b.row.wins !== a.row.wins) return b.row.wins - a.row.wins;
    if (b.row.pointDiff !== a.row.pointDiff) {
      return b.row.pointDiff - a.row.pointDiff;
    }
    return b.row.pointsFor - a.row.pointsFor;
  });
}

function pairPotsAvoidingSameGroup(
  pot1: readonly SeededRef[],
  pot2: readonly SeededRef[],
  rng: RngFn,
): Array<[string, string | null]> {
  const perms = generatePermutations(pot2);
  const validPerms = perms.filter((perm) =>
    perm.every((b, idx) => b.groupId !== pot1[idx].groupId),
  );
  const chosenPool = validPerms.length > 0 ? validPerms : perms;
  const chosen = chosenPool[rng(chosenPool.length)];
  return pot1.map((a, idx) => [a.entryId, chosen[idx].entryId]);
}

function pairPotsWithByes(
  sortedPot1: readonly SeededRef[],
  pot2: readonly SeededRef[],
  rng: RngFn,
): Array<[string, string | null]> {
  // Best seeds in pot1 get BYEs when pot2 has fewer entries than pot1
  const paddedPot2: Array<SeededRef | null> = [...pot2];
  while (paddedPot2.length < sortedPot1.length) {
    paddedPot2.push(null);
  }

  const byeCount = sortedPot1.length - pot2.length;
  const pot1ReceivingByes = sortedPot1.slice(0, byeCount);
  const pot1Playing = sortedPot1.slice(byeCount);

  const perms = generatePermutations(pot2);
  const validPerms = perms.filter((perm) =>
    perm.every((b, idx) => b.groupId !== pot1Playing[idx].groupId),
  );
  const chosenPool = validPerms.length > 0 ? validPerms : perms;
  const chosen = chosenPool.length > 0 ? chosenPool[rng(chosenPool.length)] : [];

  const pairs: Array<[string, string | null]> = [
    ...pot1ReceivingByes.map(
      (a): [string, string | null] => [a.entryId, null],
    ),
    ...pot1Playing.map(
      (a, idx): [string, string | null] => [a.entryId, chosen[idx]?.entryId ?? null],
    ),
  ];

  // Spread BYEs across bracket halves: [QF1 (bye1), QF2 (play1), QF3 (bye2), QF4 (play2)]
  if (pairs.length === 4) {
    return [pairs[0], pairs[2], pairs[1], pairs[3]];
  }
  return pairs;
}

function generatePermutations<T>(items: readonly T[]): T[][] {
  if (items.length === 0) return [[]];
  if (items.length === 1) return [[items[0]]];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const perm of generatePermutations(rest)) {
      result.push([items[i], ...perm]);
    }
  }
  return result;
}

function build8Bracket(
  series: TournamentSeries,
  seriesLabel: string,
  qfPairs: Array<[string, string | null]>,
  allocNum: () => number,
): TournamentMatch[] {
  const prefix = `ko-${series}`;
  const sf1Id = `${prefix}-sf-1`;
  const sf2Id = `${prefix}-sf-2`;
  const finalId = `${prefix}-final`;
  const thirdId = `${prefix}-third`;

  const qfMatches: TournamentMatch[] = qfPairs.map(([a, b], idx) => {
    const isBye = b === null;
    return {
      id: `${prefix}-qf-${idx + 1}`,
      stage: 'knockout',
      series,
      round: TournamentMatchRound.QF,
      groupId: null,
      matchNumber: allocNum(),
      courtNumber: null,
      scheduleSlot: null,
      label: `${seriesLabel} · Quartas ${idx + 1}`,
      sideAEntryIds: [a],
      sideBEntryIds: b ? [b] : [],
      isBye,
      sets: [],
      status: isBye
        ? TournamentMatchStatus.COMPLETED
        : TournamentMatchStatus.PENDING,
      winnerSide: isBye ? 'A' : null,
      nextMatchId: idx < 2 ? sf1Id : sf2Id,
      nextMatchSlot: idx % 2 === 0 ? 'A' : 'B',
      loserNextMatchId: null,
      loserNextMatchSlot: null,
    };
  });

  const sfMatches: TournamentMatch[] = [0, 1].map((idx) => ({
    id: idx === 0 ? sf1Id : sf2Id,
    stage: 'knockout',
    series,
    round: TournamentMatchRound.SF,
    groupId: null,
    matchNumber: allocNum(),
    courtNumber: null,
    scheduleSlot: null,
    label: `${seriesLabel} · Semifinal ${idx + 1}`,
    sideAEntryIds: [],
    sideBEntryIds: [],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: finalId,
    nextMatchSlot: idx === 0 ? 'A' : 'B',
    loserNextMatchId: thirdId,
    loserNextMatchSlot: idx === 0 ? 'A' : 'B',
  }));

  const thirdMatch: TournamentMatch = {
    id: thirdId,
    stage: 'knockout',
    series,
    round: TournamentMatchRound.THIRD_PLACE,
    groupId: null,
    matchNumber: allocNum(),
    courtNumber: null,
    scheduleSlot: null,
    label: `${seriesLabel} · Disputa de 3º Lugar`,
    sideAEntryIds: [],
    sideBEntryIds: [],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
  };

  const finalMatch: TournamentMatch = {
    id: finalId,
    stage: 'knockout',
    series,
    round: TournamentMatchRound.FINAL,
    groupId: null,
    matchNumber: allocNum(),
    courtNumber: null,
    scheduleSlot: null,
    label: `${seriesLabel} · Final`,
    sideAEntryIds: [],
    sideBEntryIds: [],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
  };

  let all: TournamentMatch[] = [...qfMatches, ...sfMatches, thirdMatch, finalMatch];
  for (const qf of qfMatches) {
    if (qf.isBye) {
      all = propagateKnockoutResult(all, qf);
    }
  }
  return all;
}

function buildSmallBracket(
  series: TournamentSeries,
  seriesLabel: string,
  sfPairs: Array<[string, string | null]>,
  allocNum: () => number,
): TournamentMatch[] {
  const prefix = `ko-${series}`;
  if (sfPairs.length === 1) {
    const [a, b] = sfPairs[0];
    return [
      {
        id: `${prefix}-final`,
        stage: 'knockout',
        series,
        round: TournamentMatchRound.FINAL,
        groupId: null,
        matchNumber: allocNum(),
        courtNumber: null,
        scheduleSlot: null,
        label: `${seriesLabel} · Final`,
        sideAEntryIds: [a],
        sideBEntryIds: b ? [b] : [],
        isBye: b === null,
        sets: [],
        status:
          b === null
            ? TournamentMatchStatus.COMPLETED
            : TournamentMatchStatus.PENDING,
        winnerSide: b === null ? 'A' : null,
        nextMatchId: null,
        nextMatchSlot: null,
        loserNextMatchId: null,
        loserNextMatchSlot: null,
      },
    ];
  }

  const finalId = `${prefix}-final`;
  const thirdId = `${prefix}-third`;
  const hasAnyBye = sfPairs.some(([, b]) => b === null);

  const sfMatches: TournamentMatch[] = sfPairs.map(([a, b], idx) => {
    const isBye = b === null;
    return {
      id: `${prefix}-sf-${idx + 1}`,
      stage: 'knockout',
      series,
      round: TournamentMatchRound.SF,
      groupId: null,
      matchNumber: allocNum(),
      courtNumber: null,
      scheduleSlot: null,
      label: `${seriesLabel} · Semifinal ${idx + 1}`,
      sideAEntryIds: [a],
      sideBEntryIds: b ? [b] : [],
      isBye,
      sets: [],
      status: isBye
        ? TournamentMatchStatus.COMPLETED
        : TournamentMatchStatus.PENDING,
      winnerSide: isBye ? 'A' : null,
      nextMatchId: finalId,
      nextMatchSlot: idx === 0 ? 'A' : 'B',
      loserNextMatchId: hasAnyBye ? null : thirdId,
      loserNextMatchSlot: hasAnyBye ? null : idx === 0 ? 'A' : 'B',
    };
  });

  const extraMatches: TournamentMatch[] = [];
  if (!hasAnyBye) {
    extraMatches.push({
      id: thirdId,
      stage: 'knockout',
      series,
      round: TournamentMatchRound.THIRD_PLACE,
      groupId: null,
      matchNumber: allocNum(),
      courtNumber: null,
      scheduleSlot: null,
      label: `${seriesLabel} · Disputa de 3º Lugar`,
      sideAEntryIds: [],
      sideBEntryIds: [],
      isBye: false,
      sets: [],
      status: TournamentMatchStatus.PENDING,
      winnerSide: null,
      nextMatchId: null,
      nextMatchSlot: null,
      loserNextMatchId: null,
      loserNextMatchSlot: null,
    });
  }

  extraMatches.push({
    id: finalId,
    stage: 'knockout',
    series,
    round: TournamentMatchRound.FINAL,
    groupId: null,
    matchNumber: allocNum(),
    courtNumber: null,
    scheduleSlot: null,
    label: `${seriesLabel} · Final`,
    sideAEntryIds: [],
    sideBEntryIds: [],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
  });

  let all: TournamentMatch[] = [...sfMatches, ...extraMatches];
  for (const sf of sfMatches) {
    if (sf.isBye) {
      all = propagateKnockoutResult(all, sf);
    }
  }
  return all;
}

function buildKob4PlayerMatches(
  group: TournamentGroup,
  startNumber: number,
  courtNumber = 1,
): TournamentMatch[] {
  const [p0, p1, p2, p3] = group.entryIds;
  const isFinal = group.stage === 'final_group';
  const rounds: Array<[string, string, string, string]> = [
    [p0, p1, p2, p3],
    [p0, p2, p1, p3],
    [p0, p3, p1, p2],
  ];

  return rounds.map(([a1, a2, b1, b2], idx) => ({
    id: `${group.id}-m-${idx + 1}`,
    stage: group.stage,
    series: null,
    round: isFinal
      ? TournamentMatchRound.KOB_FINAL
      : TournamentMatchRound.GROUP,
    groupId: group.id,
    matchNumber: startNumber + idx,
    courtNumber,
    scheduleSlot: idx + 1,
    label: `${group.name} · Rodada ${idx + 1}`,
    sideAEntryIds: [a1, a2],
    sideBEntryIds: [b1, b2],
    isBye: false,
    sets: [],
    status: TournamentMatchStatus.PENDING,
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
  }));
}

function orderKnockoutMatches(
  matches: readonly TournamentMatch[],
  startNumber: number,
): TournamentMatch[] {
  const byRound = new Map<TournamentMatchRound, TournamentMatch[]>([
    [TournamentMatchRound.QF, []],
    [TournamentMatchRound.SF, []],
    [TournamentMatchRound.THIRD_PLACE, []],
    [TournamentMatchRound.FINAL, []],
  ]);

  for (const m of matches) {
    byRound.get(m.round)?.push(m);
  }

  const ordered: TournamentMatch[] = [];
  let lastRealSeries: TournamentSeries | null = null;

  const interleaveTwoSeries = (
    firstList: readonly TournamentMatch[],
    secondList: readonly TournamentMatch[],
  ) => {
    const lists = [firstList, secondList].filter((l) => l.length > 0);
    if (lists.length === 0) return;
    if (lists.length === 1) {
      for (const m of lists[0]) {
        ordered.push(m);
        if (!m.isBye) lastRealSeries = m.series;
      }
      return;
    }

    const cursors = [0, 0];
    const flushByes = (i: number) => {
      while (cursors[i] < lists[i].length && lists[i][cursors[i]].isBye) {
        ordered.push(lists[i][cursors[i]]);
        cursors[i] += 1;
      }
    };
    const remReal = (i: number) => {
      let c = 0;
      for (let k = cursors[i]; k < lists[i].length; k += 1) {
        if (!lists[i][k].isBye) c += 1;
      }
      return c;
    };

    flushByes(0);
    flushByes(1);

    let turn = 0;
    while (remReal(0) > 0 || remReal(1) > 0) {
      const r0 = remReal(0);
      const r1 = remReal(1);
      let pick: 0 | 1;
      if (r0 === 0) {
        pick = 1;
      } else if (r1 === 0) {
        pick = 0;
      } else if (r0 > r1 && lastRealSeries !== lists[0][cursors[0]].series) {
        pick = 0;
      } else if (r1 > r0 && lastRealSeries !== lists[1][cursors[1]].series) {
        pick = 1;
      } else if (lastRealSeries === lists[0][cursors[0]].series) {
        pick = 1;
      } else if (lastRealSeries === lists[1][cursors[1]].series) {
        pick = 0;
      } else {
        pick = turn % 2 === 0 ? 0 : 1;
      }

      const m = lists[pick][cursors[pick]];
      cursors[pick] += 1;
      ordered.push(m);
      lastRealSeries = m.series;
      turn += 1;
      flushByes(pick);
    }

    flushByes(0);
    flushByes(1);
  };

  // 1. QF: Ouro & Prata interleaved
  const qfs = byRound.get(TournamentMatchRound.QF) ?? [];
  const ouroQfs = qfs.filter((m) => m.series === TournamentSeries.OURO);
  const prataQfs = qfs.filter((m) => m.series === TournamentSeries.PRATA);
  interleaveTwoSeries(ouroQfs, prataQfs);

  // 2. SF: avoid Ouro 3rd place immediately following Ouro SF2 when Prata has 1 real SF and no 3rd place
  const sfs = byRound.get(TournamentMatchRound.SF) ?? [];
  const ouroSfs = sfs.filter((m) => m.series === TournamentSeries.OURO);
  const prataSfs = sfs.filter((m) => m.series === TournamentSeries.PRATA);
  const thirds = byRound.get(TournamentMatchRound.THIRD_PLACE) ?? [];
  const ouroHasThird = thirds.some((m) => m.series === TournamentSeries.OURO);
  const prataHasThird = thirds.some((m) => m.series === TournamentSeries.PRATA);
  const ouroRealSfs = ouroSfs.filter((m) => !m.isBye).length;
  const prataRealSfs = prataSfs.filter((m) => !m.isBye).length;

  if (
    ouroHasThird &&
    !prataHasThird &&
    prataRealSfs === 1 &&
    ouroRealSfs === 2
  ) {
    for (const m of ouroSfs) {
      ordered.push(m);
      if (!m.isBye) lastRealSeries = m.series;
    }
    for (const m of prataSfs) {
      ordered.push(m);
      if (!m.isBye) lastRealSeries = m.series;
    }
  } else {
    const first =
      lastRealSeries === TournamentSeries.OURO && prataRealSfs > 0
        ? prataSfs
        : ouroSfs;
    const second = first === ouroSfs ? prataSfs : ouroSfs;
    interleaveTwoSeries(first, second);
  }

  // 3. THIRD_PLACE: start with the series that did not play the last real SF
  const ouroThird = thirds.find((m) => m.series === TournamentSeries.OURO);
  const prataThird = thirds.find((m) => m.series === TournamentSeries.PRATA);
  if (ouroThird && prataThird) {
    if (lastRealSeries === TournamentSeries.OURO) {
      ordered.push(prataThird, ouroThird);
      lastRealSeries = TournamentSeries.OURO;
    } else {
      ordered.push(ouroThird, prataThird);
      lastRealSeries = TournamentSeries.PRATA;
    }
  } else if (ouroThird) {
    ordered.push(ouroThird);
    lastRealSeries = TournamentSeries.OURO;
  } else if (prataThird) {
    ordered.push(prataThird);
    lastRealSeries = TournamentSeries.PRATA;
  }

  // 4. FINAL: Prata Final first, Ouro Final last
  const finals = byRound.get(TournamentMatchRound.FINAL) ?? [];
  const prataFinal = finals.find((m) => m.series === TournamentSeries.PRATA);
  const ouroFinal = finals.find((m) => m.series === TournamentSeries.OURO);
  if (prataFinal) ordered.push(prataFinal);
  if (ouroFinal) ordered.push(ouroFinal);

  let num = startNumber;
  for (const m of ordered) {
    m.matchNumber = m.isBye ? 0 : num++;
  }
  return ordered;
}
