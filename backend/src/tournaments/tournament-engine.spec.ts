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
});
