import { BadRequestException } from '@nestjs/common';
import {
  applyPointDelta,
  computeGroupStandings,
  computePodium,
  generateDoublesGroupStage,
  generateDoublesKnockout,
  generateKingOfBeachFinalStage,
  generateKingOfBeachGroupStage,
  propagateKnockoutResult,
  resolveGroupTieBreak,
  validateAndApplyFinalSets,
  type RngFn,
} from './tournament-engine.js';
import {
  TournamentEntry,
  TournamentFormat,
  TournamentGroup,
  TournamentMatch,
  TournamentMatchRound,
  TournamentMatchStatus,
  TournamentPlayerSource,
  TournamentSeries,
  TournamentStatus,
} from './schemas/tournament-category.schema.js';
import {
  StudentGender,
  StudentLevel,
} from '../students/schemas/student.schema.js';

const deterministicRng: RngFn = (max) => (max > 1 ? 0 : 0);

function makeEntries(count: number, prefix = 'E'): TournamentEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx + 1}`,
    displayName: `Dupla ${idx + 1}`,
    players: [
      {
        source: TournamentPlayerSource.STUDENT,
        refId: `p-${idx + 1}-a`,
        name: `Jogador ${idx + 1}A`,
        gender: StudentGender.MASCULINO,
        level: StudentLevel.INTERMEDIARIO,
      },
      {
        source: TournamentPlayerSource.STUDENT,
        refId: `p-${idx + 1}-b`,
        name: `Jogador ${idx + 1}B`,
        gender: StudentGender.FEMININO,
        level: StudentLevel.INTERMEDIARIO,
      },
    ],
    registeredByUserId: null,
    createdAt: new Date('2026-12-14T12:00:00Z'),
  }));
}

describe('tournament-engine', () => {
  describe('pontuação "vai a 2" (ponto a ponto e placar final)', () => {
    it('encerra set de 15 pontos em 15x13, continua em 15x14 e fecha em 16x14', () => {
      let sets = [{ scoreA: 14, scoreB: 13 }];

      const win15x13 = applyPointDelta(sets, 'A', 1, 15, 1);
      expect(win15x13.status).toBe(TournamentMatchStatus.COMPLETED);
      expect(win15x13.winnerSide).toBe('A');
      expect(win15x13.sets).toEqual([{ scoreA: 15, scoreB: 13 }]);

      sets = [{ scoreA: 14, scoreB: 14 }];
      const tied15x14 = applyPointDelta(sets, 'A', 1, 15, 1);
      expect(tied15x14.status).toBe(TournamentMatchStatus.IN_PROGRESS);
      expect(tied15x14.winnerSide).toBeNull();
      expect(tied15x14.sets).toEqual([{ scoreA: 15, scoreB: 14 }]);

      const win16x14 = applyPointDelta(tied15x14.sets, 'A', 1, 15, 1);
      expect(win16x14.status).toBe(TournamentMatchStatus.COMPLETED);
      expect(win16x14.winnerSide).toBe('A');
      expect(win16x14.sets).toEqual([{ scoreA: 16, scoreB: 14 }]);
    });

    it('suporta correção com -1 e múltiplos sets (setsToWin = 2)', () => {
      let state = applyPointDelta([{ scoreA: 17, scoreB: 10 }], 'A', 1, 18, 2);
      expect(state.status).toBe(TournamentMatchStatus.IN_PROGRESS);
      expect(state.sets).toEqual([
        { scoreA: 18, scoreB: 10 },
        { scoreA: 0, scoreB: 0 },
      ]);

      // Decrementing from empty 2nd set reverts back to 1st set
      state = applyPointDelta(state.sets, 'A', -1, 18, 2);
      expect(state.status).toBe(TournamentMatchStatus.IN_PROGRESS);
      expect(state.sets).toEqual([{ scoreA: 17, scoreB: 10 }]);

      // Finish 1st and 2nd sets with 21 pts
      const finalRes = validateAndApplyFinalSets(
        [
          { scoreA: 21, scoreB: 19 },
          { scoreA: 19, scoreB: 21 },
          { scoreA: 22, scoreB: 20 },
        ],
        21,
        2,
      );
      expect(finalRes.status).toBe(TournamentMatchStatus.COMPLETED);
      expect(finalRes.winnerSide).toBe('A');
    });

    it('rejeita placar final que não respeite o mínimo ou a diferença de 2 pontos', () => {
      expect(() =>
        validateAndApplyFinalSets([{ scoreA: 18, scoreB: 17 }], 18, 1),
      ).toThrow(BadRequestException);
      expect(() =>
        validateAndApplyFinalSets([{ scoreA: 17, scoreB: 14 }], 18, 1),
      ).toThrow(BadRequestException);
    });
  });

  describe('fase de grupos, classificação e sorteio de desempate', () => {
    it('gera 4 grupos de 4 duplas para 16 inscritos (6 jogos por grupo)', () => {
      const entries = makeEntries(16);
      const { groups, matches, status } = generateDoublesGroupStage(
        entries,
        deterministicRng,
      );
      expect(status).toBe(TournamentStatus.GROUPS);
      expect(groups).toHaveLength(4);
      expect(groups.every((g) => g.entryIds.length === 4)).toBe(true);
      expect(matches).toHaveLength(24);
    });

    it('distribui grupos proporcionais para 14, 8 e 4 duplas', () => {
      const res14 = generateDoublesGroupStage(makeEntries(14), deterministicRng);
      expect(res14.groups.map((g) => g.entryIds.length)).toEqual([4, 4, 3, 3]);

      const res8 = generateDoublesGroupStage(makeEntries(8), deterministicRng);
      expect(res8.groups.map((g) => g.entryIds.length)).toEqual([4, 4]);

      const res4 = generateDoublesGroupStage(makeEntries(4), deterministicRng);
      expect(res4.groups.map((g) => g.entryIds.length)).toEqual([4]);
    });

    it('ordena por vitórias, depois saldo de pontos, depois pontos feitos e detecta empate exato para sorteio', () => {
      const entries = makeEntries(3);
      const group: TournamentGroup = {
        id: 'group-A',
        name: 'Grupo A',
        stage: 'group',
        entryIds: ['E-1', 'E-2', 'E-3'],
        tieBreakOrder: [],
      };
      const matches: TournamentMatch[] = [
        // E-1 beats E-2 18x16
        {
          id: 'm1',
          stage: 'group',
          series: null,
          round: TournamentMatchRound.GROUP,
          groupId: 'group-A',
          matchNumber: 1,
          label: 'J1',
          sideAEntryIds: ['E-1'],
          sideBEntryIds: ['E-2'],
          isBye: false,
          sets: [{ scoreA: 18, scoreB: 16 }],
          status: TournamentMatchStatus.COMPLETED,
          winnerSide: 'A',
          nextMatchId: null,
          nextMatchSlot: null,
          loserNextMatchId: null,
          loserNextMatchSlot: null,
        },
        // E-2 beats E-3 18x16
        {
          id: 'm2',
          stage: 'group',
          series: null,
          round: TournamentMatchRound.GROUP,
          groupId: 'group-A',
          matchNumber: 2,
          label: 'J2',
          sideAEntryIds: ['E-2'],
          sideBEntryIds: ['E-3'],
          isBye: false,
          sets: [{ scoreA: 18, scoreB: 16 }],
          status: TournamentMatchStatus.COMPLETED,
          winnerSide: 'A',
          nextMatchId: null,
          nextMatchSlot: null,
          loserNextMatchId: null,
          loserNextMatchSlot: null,
        },
        // E-3 beats E-1 18x16 -> triple tie (1 win, 0 diff, 34 PF)
        {
          id: 'm3',
          stage: 'group',
          series: null,
          round: TournamentMatchRound.GROUP,
          groupId: 'group-A',
          matchNumber: 3,
          label: 'J3',
          sideAEntryIds: ['E-3'],
          sideBEntryIds: ['E-1'],
          isBye: false,
          sets: [{ scoreA: 18, scoreB: 16 }],
          status: TournamentMatchStatus.COMPLETED,
          winnerSide: 'A',
          nextMatchId: null,
          nextMatchSlot: null,
          loserNextMatchId: null,
          loserNextMatchSlot: null,
        },
      ];

      const standings = computeGroupStandings(group, entries, matches);
      expect(standings.allMatchesCompleted).toBe(true);
      expect(standings.needsTieBreakDraw).toBe(true);
      expect(standings.unresolvedTieClusters).toEqual([['E-1', 'E-2', 'E-3']]);

      group.tieBreakOrder = resolveGroupTieBreak(standings, deterministicRng);
      const resolved = computeGroupStandings(group, entries, matches);
      expect(resolved.needsTieBreakDraw).toBe(false);
      expect(resolved.rows.every((r) => r.tieResolvedByDraw)).toBe(true);
    });
  });

  describe('mata-mata Séries Ouro e Prata com 3º lugar', () => {
    it('gera QF->SF->Final+3º lugar para Ouro e Prata evitando confrontos do mesmo grupo e propagando resultados', () => {
      const entries = makeEntries(16);
      const { groups, matches: groupMatches } = generateDoublesGroupStage(
        entries,
        deterministicRng,
      );

      // Complete all 24 group matches with deterministic different scores so no tie exists
      const completedGroupMatches = groupMatches.map((m, idx) => {
        m.sets = [{ scoreA: 18, scoreB: (idx % 10) + 5 }];
        m.status = TournamentMatchStatus.COMPLETED;
        m.winnerSide = 'A';
        return m;
      });

      const { matches: koMatches, status } = generateDoublesKnockout(
        groups,
        entries,
        completedGroupMatches,
        deterministicRng,
      );

      expect(status).toBe(TournamentStatus.KNOCKOUT);
      // Each series has 4 QF + 2 SF + 1 3rd place + 1 Final = 8 matches -> 16 total
      expect(koMatches).toHaveLength(16);

      const groupByEntry = new Map<string, string>();
      for (const g of groups) {
        for (const eid of g.entryIds) groupByEntry.set(eid, g.id);
      }

      const ouroQfs = koMatches.filter(
        (m) =>
          m.series === TournamentSeries.OURO &&
          m.round === TournamentMatchRound.QF,
      );
      expect(ouroQfs).toHaveLength(4);
      for (const qf of ouroQfs) {
        expect(groupByEntry.get(qf.sideAEntryIds[0])).not.toBe(
          groupByEntry.get(qf.sideBEntryIds[0]),
        );
      }

      // Play Ouro QFs, SFs, 3rd place and Final and verify podium
      let allMatches = [...completedGroupMatches, ...koMatches];
      for (const round of [
        TournamentMatchRound.QF,
        TournamentMatchRound.SF,
      ]) {
        const roundIds = allMatches
          .filter(
            (x) => x.series === TournamentSeries.OURO && x.round === round,
          )
          .map((x) => x.id);

        for (const matchId of roundIds) {
          const target = allMatches.find((x) => x.id === matchId)!;
          target.sets = [{ scoreA: 18, scoreB: 10 }];
          target.status = TournamentMatchStatus.COMPLETED;
          target.winnerSide = 'A';
          allMatches = propagateKnockoutResult(allMatches, target);
        }
      }

      const ouroThird = allMatches.find(
        (m) =>
          m.series === TournamentSeries.OURO &&
          m.round === TournamentMatchRound.THIRD_PLACE,
      )!;
      const ouroFinal = allMatches.find(
        (m) =>
          m.series === TournamentSeries.OURO &&
          m.round === TournamentMatchRound.FINAL,
      )!;
      expect(ouroThird.sideAEntryIds).toHaveLength(1);
      expect(ouroThird.sideBEntryIds).toHaveLength(1);
      expect(ouroFinal.sideAEntryIds).toHaveLength(1);
      expect(ouroFinal.sideBEntryIds).toHaveLength(1);

      ouroThird.sets = [{ scoreA: 18, scoreB: 12 }];
      ouroThird.status = TournamentMatchStatus.COMPLETED;
      ouroThird.winnerSide = 'A';

      ouroFinal.sets = [{ scoreA: 18, scoreB: 15 }];
      ouroFinal.status = TournamentMatchStatus.COMPLETED;
      ouroFinal.winnerSide = 'A';

      const podium = computePodium(
        TournamentFormat.DOUBLES_MALE,
        TournamentStatus.KNOCKOUT,
        entries,
        allMatches,
        [],
      );
      expect(podium.ouro?.first?.entryId).toBe(ouroFinal.sideAEntryIds[0]);
      expect(podium.ouro?.second?.entryId).toBe(ouroFinal.sideBEntryIds[0]);
      expect(podium.ouro?.third?.entryId).toBe(ouroThird.sideAEntryIds[0]);
    });

    it('gera BYEs automáticos na Série Prata quando há 14 duplas (6 na Prata)', () => {
      const entries = makeEntries(14);
      const { groups, matches: groupMatches } = generateDoublesGroupStage(
        entries,
        deterministicRng,
      );
      const completedGroupMatches = groupMatches.map((m, idx) => {
        m.sets = [{ scoreA: 18, scoreB: (idx % 8) + 6 }];
        m.status = TournamentMatchStatus.COMPLETED;
        m.winnerSide = 'A';
        return m;
      });

      const { matches: koMatches } = generateDoublesKnockout(
        groups,
        entries,
        completedGroupMatches,
        deterministicRng,
      );

      const prataByes = koMatches.filter(
        (m) => m.series === TournamentSeries.PRATA && m.isBye,
      );
      expect(prataByes).toHaveLength(2);
      const prataSfs = koMatches.filter(
        (m) =>
          m.series === TournamentSeries.PRATA &&
          m.round === TournamentMatchRound.SF,
      );
      const preFilledSlots = prataSfs.reduce(
        (acc, sf) =>
          acc + (sf.sideAEntryIds.length > 0 ? 1 : 0) + (sf.sideBEntryIds.length > 0 ? 1 : 0),
        0,
      );
      expect(preFilledSlots).toBe(2);
    });
  });

  describe('Rei da Praia', () => {
    it('gera 2 grupos de 4 para 8 jogadores e zera pontos da 1ª fase na Fase Final', () => {
      const entries = makeEntries(8, 'K');
      const { groups, matches, status } = generateKingOfBeachGroupStage(
        entries,
        deterministicRng,
      );
      expect(status).toBe(TournamentStatus.GROUPS);
      expect(groups).toHaveLength(2);
      expect(matches).toHaveLength(6);

      // Finish 1st phase with varying scores so top 2 of each group are clear
      const completedGroupMatches = matches.map((m, idx) => {
        m.sets = [{ scoreA: 18, scoreB: 8 + idx }];
        m.status = TournamentMatchStatus.COMPLETED;
        m.winnerSide = 'A';
        return m;
      });

      const { finalGroup, finalMatches, status: nextStatus } =
        generateKingOfBeachFinalStage(
          groups,
          entries,
          completedGroupMatches,
          deterministicRng,
        );

      expect(nextStatus).toBe(TournamentStatus.FINAL_GROUP);
      expect(finalGroup.id).toBe('FINAL');
      expect(finalGroup.entryIds).toHaveLength(4);
      expect(finalMatches).toHaveLength(3);

      // Standings of Fase Final start at 0 before final matches are played
      const allMatches = [...completedGroupMatches, ...finalMatches];
      const finalStandingsBefore = computeGroupStandings(
        finalGroup,
        entries,
        allMatches,
      );
      expect(
        finalStandingsBefore.rows.every(
          (r) => r.played === 0 && r.wins === 0 && r.pointsFor === 0,
        ),
      ).toBe(true);

      // Play all 3 final matches with distinct margins so there is no tie
      finalMatches.forEach((fm, idx) => {
        fm.sets = [{ scoreA: 18, scoreB: 10 + idx * 2 }];
        fm.status = TournamentMatchStatus.COMPLETED;
        fm.winnerSide = 'A';
      });

      const finalStandingsAfter = computeGroupStandings(
        finalGroup,
        entries,
        [...completedGroupMatches, ...finalMatches],
      );
      expect(finalStandingsAfter.needsTieBreakDraw).toBe(false);
      const podium = computePodium(
        TournamentFormat.KING_OF_THE_BEACH,
        TournamentStatus.FINAL_GROUP,
        entries,
        [...completedGroupMatches, ...finalMatches],
        [finalStandingsAfter],
      );
      expect(podium.king?.first?.entryId).toBe(
        finalStandingsAfter.rows[0].entryId,
      );
      expect(podium.king?.second?.entryId).toBe(
        finalStandingsAfter.rows[1].entryId,
      );
      expect(podium.king?.third?.entryId).toBe(
        finalStandingsAfter.rows[2].entryId,
      );
    });

    it('gera 4 jogos por jogador com parceiros distintos para 5, 6 e 7 jogadores', () => {
      for (const n of [5, 6, 7]) {
        const { groups, matches } = generateKingOfBeachGroupStage(
          makeEntries(n, 'K'),
          deterministicRng,
        );
        expect(groups).toHaveLength(1);
        const playCount = new Map<string, number>();
        const partners = new Map<string, Set<string>>();
        for (const id of groups[0].entryIds) {
          playCount.set(id, 0);
          partners.set(id, new Set());
        }
        for (const m of matches) {
          const [a1, a2] = m.sideAEntryIds;
          const [b1, b2] = m.sideBEntryIds;
          for (const id of [a1, a2, b1, b2]) {
            playCount.set(id, (playCount.get(id) ?? 0) + 1);
          }
          partners.get(a1)!.add(a2);
          partners.get(a2)!.add(a1);
          partners.get(b1)!.add(b2);
          partners.get(b2)!.add(b1);
        }
        for (const id of groups[0].entryIds) {
          expect(playCount.get(id)).toBe(4);
          expect(partners.get(id)!.size).toBe(4);
        }
      }
    });
  });

  describe('ordenação de jogos em 2 quadras evitando confrontos consecutivos', () => {
    function measureLinearContinuity(matches: readonly TournamentMatch[]) {
      let consecutiveOverlaps = 0;
      let maxStreak = 0;
      const streak = new Map<string, number>();

      for (let i = 0; i < matches.length; i += 1) {
        const cur = [
          ...matches[i].sideAEntryIds,
          ...matches[i].sideBEntryIds,
        ];
        const prev =
          i > 0
            ? [...matches[i - 1].sideAEntryIds, ...matches[i - 1].sideBEntryIds]
            : [];

        for (const id of cur) {
          if (prev.includes(id)) consecutiveOverlaps += 1;
          const s = prev.includes(id) ? (streak.get(id) ?? 1) + 1 : 1;
          streak.set(id, s);
          if (s > maxStreak) maxStreak = s;
        }
        for (const id of streak.keys()) {
          if (!cur.includes(id)) streak.set(id, 0);
        }
      }

      return { consecutiveOverlaps, maxStreak };
    }

    function analyzeTwoCourtSlots(matches: readonly TournamentMatch[]) {
      const bySlot = new Map<number, TournamentMatch[]>();
      for (const m of matches) {
        expect(m.scheduleSlot).toBeTypeOf('number');
        const slot = m.scheduleSlot!;
        const list = bySlot.get(slot) ?? [];
        list.push(m);
        bySlot.set(slot, list);
      }

      const slotKeys = [...bySlot.keys()].sort((a, b) => a - b);
      expect(slotKeys).toEqual(
        Array.from({ length: slotKeys.length }, (_, i) => i + 1),
      );

      const turns = slotKeys.map((slot) => {
        const list = bySlot.get(slot)!;
        expect(list.length).toBeGreaterThanOrEqual(1);
        expect(list.length).toBeLessThanOrEqual(2);
        const courts = list.map((m) => m.courtNumber).sort((a, b) => a! - b!);
        expect(courts).toEqual(list.length === 2 ? [1, 2] : [1]);

        if (list.length === 2) {
          const p0 = new Set([
            ...list[0].sideAEntryIds,
            ...list[0].sideBEntryIds,
          ]);
          const p1 = [...list[1].sideAEntryIds, ...list[1].sideBEntryIds];
          for (const id of p1) {
            expect(p0.has(id)).toBe(false);
          }
        }
        return list;
      });

      let consecTurns = 0;
      let maxTurnStreak = 0;
      let sameGroupFullTurns = 0;
      let fullTurns = 0;
      const streak = new Map<string, number>();

      for (let t = 0; t < turns.length; t += 1) {
        const turn = turns[t];
        if (turn.length === 2) {
          fullTurns += 1;
          if (turn[0].groupId && turn[0].groupId === turn[1].groupId) {
            sameGroupFullTurns += 1;
          }
        }

        const cur = new Set<string>();
        for (const m of turn) {
          for (const id of m.sideAEntryIds) cur.add(id);
          for (const id of m.sideBEntryIds) cur.add(id);
        }

        const prev = new Set<string>();
        if (t > 0) {
          for (const m of turns[t - 1]) {
            for (const id of m.sideAEntryIds) prev.add(id);
            for (const id of m.sideBEntryIds) prev.add(id);
          }
        }

        for (const id of cur) {
          if (prev.has(id)) consecTurns += 1;
          const nextS = prev.has(id) ? (streak.get(id) ?? 1) + 1 : 1;
          streak.set(id, nextS);
          if (nextS > maxTurnStreak) maxTurnStreak = nextS;
        }
        for (const id of streak.keys()) {
          if (!cur.has(id)) streak.set(id, 0);
        }
      }

      return {
        turns,
        consecTurns,
        maxTurnStreak,
        sameGroupFullTurns,
        fullTurns,
      };
    }

    it('duplas na fase de grupos: preenche 2 quadras sem conflito físico, prioriza mesmo grupo e evita rodadas consecutivas', () => {
      for (const n of [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20]) {
        const entries = makeEntries(n);
        const { groups, matches } = generateDoublesGroupStage(
          entries,
          deterministicRng,
        );

        const expectedTotal = groups.reduce(
          (sum, g) => sum + (g.entryIds.length * (g.entryIds.length - 1)) / 2,
          0,
        );
        expect(matches).toHaveLength(expectedTotal);
        expect(matches.map((m) => m.matchNumber)).toEqual(
          Array.from({ length: expectedTotal }, (_, i) => i + 1),
        );

        for (const g of groups) {
          const gMatches = matches.filter((m) => m.groupId === g.id);
          const expectedGroupCount =
            (g.entryIds.length * (g.entryIds.length - 1)) / 2;
          expect(gMatches).toHaveLength(expectedGroupCount);

          const uniquePairKeys = new Set(
            gMatches.map((m) =>
              [m.sideAEntryIds[0], m.sideBEntryIds[0]].sort().join('|'),
            ),
          );
          expect(uniquePairKeys.size).toBe(expectedGroupCount);

          const indices = gMatches.map((m) => Number(m.id.split('-m-')[1]));
          expect(indices).toEqual(
            Array.from({ length: expectedGroupCount }, (_, i) => i + 1),
          );
        }

        const stats = analyzeTwoCourtSlots(matches);

        if ([8, 10, 12, 13, 14, 15, 16, 20].includes(n)) {
          expect(stats.consecTurns).toBe(0);
          expect(stats.maxTurnStreak).toBe(1);
        } else if (n === 9 || n === 11) {
          expect(stats.maxTurnStreak).toBeLessThanOrEqual(2);
        }

        if ([4, 5, 8, 9, 10, 16, 20].includes(n)) {
          expect(stats.sameGroupFullTurns).toBe(stats.fullTurns);
        } else if (n === 14) {
          expect(stats.turns).toHaveLength(9);
          expect(stats.sameGroupFullTurns).toBe(6);
        } else if (n === 13) {
          expect(stats.turns).toHaveLength(8);
          expect(stats.sameGroupFullTurns).toBe(3);
        } else if (n === 15) {
          expect(stats.turns).toHaveLength(11);
          expect(stats.sameGroupFullTurns).toBeGreaterThanOrEqual(7);
        }
      }
    });

    it('Rei da Praia: coloca Grupo A na Quadra 1 e Grupo B na Quadra 2 simultaneamente para 8 jogadores e mantém Quadra 1 para 4..7', () => {
      const res8 = generateKingOfBeachGroupStage(
        makeEntries(8, 'K'),
        deterministicRng,
      );
      expect(res8.matches.map((m) => m.matchNumber)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(measureLinearContinuity(res8.matches)).toEqual({
        consecutiveOverlaps: 0,
        maxStreak: 1,
      });

      const stats8 = analyzeTwoCourtSlots(res8.matches);
      expect(stats8.turns).toHaveLength(3);
      for (const turn of stats8.turns) {
        expect(turn).toHaveLength(2);
        expect(turn[0].groupId).toBe('group-A');
        expect(turn[0].courtNumber).toBe(1);
        expect(turn[1].groupId).toBe('group-B');
        expect(turn[1].courtNumber).toBe(2);
      }

      for (const n of [4, 5, 6, 7]) {
        const res = generateKingOfBeachGroupStage(
          makeEntries(n, 'K'),
          deterministicRng,
        );
        expect(res.matches.every((m) => m.courtNumber === 1)).toBe(true);
        expect(res.matches.map((m) => m.scheduleSlot)).toEqual(
          Array.from({ length: res.matches.length }, (_, i) => i + 1),
        );
        if (n === 6) {
          const cont6 = measureLinearContinuity(res.matches);
          expect(cont6.consecutiveOverlaps).toBe(10);
          expect(cont6.maxStreak).toBeLessThanOrEqual(2);
        } else if (n === 7) {
          const cont7 = measureLinearContinuity(res.matches);
          expect(cont7.consecutiveOverlaps).toBe(6);
          expect(cont7.maxStreak).toBeLessThanOrEqual(2);
        }
      }
    });

    it('mata-mata: ordena QF -> SF -> 3º Lugar -> Final sem jogos dependentes consecutivos', () => {
      const roundOrder: Record<TournamentMatchRound, number> = {
        [TournamentMatchRound.GROUP]: 0,
        [TournamentMatchRound.QF]: 1,
        [TournamentMatchRound.SF]: 2,
        [TournamentMatchRound.THIRD_PLACE]: 3,
        [TournamentMatchRound.FINAL]: 4,
        [TournamentMatchRound.KOB_FINAL]: 5,
      };

      for (const n of [16, 14, 10, 8, 7]) {
        const entries = makeEntries(n);
        const { groups, matches: groupMatches } = generateDoublesGroupStage(
          entries,
          deterministicRng,
        );
        const completedGroups = groupMatches.map((m, idx) => {
          m.sets = [{ scoreA: 18, scoreB: (idx % 10) + 4 }];
          m.status = TournamentMatchStatus.COMPLETED;
          m.winnerSide = 'A';
          return m;
        });

        const { matches: koMatches } = generateDoublesKnockout(
          groups,
          entries,
          completedGroups,
          deterministicRng,
        );

        const realMatches = koMatches
          .filter((m) => !m.isBye)
          .sort((a, b) => a.matchNumber - b.matchNumber);

        // Sequencial a partir de groupMatches.length + 1
        expect(realMatches.map((m) => m.matchNumber)).toEqual(
          Array.from(
            { length: realMatches.length },
            (_, idx) => groupMatches.length + 1 + idx,
          ),
        );

        // BYEs com matchNumber 0
        for (const bye of koMatches.filter((m) => m.isBye)) {
          expect(bye.matchNumber).toBe(0);
        }

        // Ordem de rodadas QF -> SF -> THIRD_PLACE -> FINAL
        for (let i = 0; i < realMatches.length - 1; i += 1) {
          expect(roundOrder[realMatches[i].round]).toBeLessThanOrEqual(
            roundOrder[realMatches[i + 1].round],
          );

          // Nenhuma transição consecutiva entre um jogo real e seu próximo destino
          expect(realMatches[i].nextMatchId).not.toBe(realMatches[i + 1].id);
          expect(realMatches[i].loserNextMatchId).not.toBe(
            realMatches[i + 1].id,
          );
        }

        // Ordem relativa qf-1..4 e sf-1..2 preservada em cada série
        for (const series of [TournamentSeries.OURO, TournamentSeries.PRATA]) {
          const qfIndices = koMatches
            .filter(
              (m) =>
                m.series === series && m.round === TournamentMatchRound.QF,
            )
            .map((m) => Number(m.id.split('-qf-')[1]));
          expect(qfIndices).toEqual(
            [...qfIndices].sort((a, b) => a - b),
          );

          const sfIndices = koMatches
            .filter(
              (m) =>
                m.series === series && m.round === TournamentMatchRound.SF,
            )
            .map((m) => Number(m.id.split('-sf-')[1]));
          expect(sfIndices).toEqual(
            [...sfIndices].sort((a, b) => a - b),
          );
        }
      }
    });
  });
});
