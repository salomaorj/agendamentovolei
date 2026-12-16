import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const ts = require(path.join(frontendRoot, 'node_modules/typescript'));

function loadTs(relPath, extraModules = {}) {
  const fullPath = path.join(frontendRoot, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  const localRequire = (spec) => extraModules[spec] ?? require(spec);
  new Function('exports', 'require', 'module', outputText)(
    mod.exports,
    localRequire,
    mod,
  );
  return mod.exports;
}

const dateMod = loadTs('src/utils/date.ts', {
  '../types': { WEEKDAY_OPTIONS: [] },
});
const tournament = loadTs('src/utils/tournament.ts', { './date': dateMod });

function makeCat(overrides = {}) {
  return {
    _id: 'cat-1',
    slug: 'mista-intermediario',
    name: 'Duplas Mistas — Intermediário / Intermediário Plus',
    categoryLabel: 'Intermediário / Intermediário Plus',
    format: 'doubles_mixed',
    date: '2026-12-26',
    maxEntries: 16,
    pointsToWin: 18,
    setsToWin: 1,
    registrationOpen: true,
    status: 'registration',
    displayOrder: 1,
    entries: [
      {
        id: 'e1',
        displayName: 'Dupla 1',
        players: [],
        createdAt: '',
        isMine: false,
      },
      {
        id: 'e2',
        displayName: 'Dupla 2',
        players: [],
        createdAt: '',
        isMine: false,
      },
      {
        id: 'e3',
        displayName: 'Dupla 3',
        players: [],
        createdAt: '',
        isMine: false,
      },
      {
        id: 'e4',
        displayName: 'Dupla 4',
        players: [],
        createdAt: '',
        isMine: false,
      },
    ],
    groups: [
      {
        id: 'g1',
        name: 'Grupo A',
        stage: 'group',
        entryIds: ['e1', 'e2', 'e3', 'e4'],
        tieBreakOrder: [],
      },
    ],
    matches: [],
    standingsByGroup: [],
    podium: {},
    hasScoredMatches: false,
    canDrawGroups: false,
    canDrawNextPhase: false,
    canResetPhase: false,
    ...overrides,
  };
}

function makeMatch(overrides = {}) {
  return {
    id: 'm1',
    stage: 'group',
    series: null,
    round: 'group',
    groupId: 'g1',
    matchNumber: 1,
    courtNumber: 1,
    scheduleSlot: 1,
    label: 'Grupo A · Jogo 1',
    sideAEntryIds: ['e1'],
    sideBEntryIds: ['e2'],
    isBye: false,
    sets: [],
    status: 'pending',
    winnerSide: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
    ...overrides,
  };
}

describe('frontend/src/utils/tournament.ts', () => {
  it('computeTournamentStatus classifica scheduled, in_progress e completed corretamente', () => {
    assert.equal(tournament.computeTournamentStatus([]), 'scheduled');
    assert.equal(
      tournament.computeTournamentStatus([makeCat({ status: 'registration' })]),
      'scheduled',
    );
    assert.equal(
      tournament.computeTournamentStatus([
        makeCat({ status: 'registration' }),
        makeCat({ _id: 'c2', status: 'groups' }),
      ]),
      'in_progress',
    );
    assert.equal(
      tournament.computeTournamentStatus([
        makeCat({ status: 'knockout' }),
        makeCat({ _id: 'c2', status: 'final_group' }),
      ]),
      'in_progress',
    );
    assert.equal(
      tournament.computeTournamentStatus([
        makeCat({
          status: 'registration',
          matches: [makeMatch({ status: 'in_progress' })],
        }),
      ]),
      'in_progress',
    );
    assert.equal(
      tournament.computeTournamentStatus([
        makeCat({ status: 'completed' }),
        makeCat({ _id: 'c2', status: 'completed' }),
      ]),
      'completed',
    );
    assert.equal(
      tournament.computeTournamentStatus([
        makeCat({ status: 'completed' }),
        makeCat({ _id: 'c2', status: 'registration' }),
      ]),
      'in_progress',
    );
  });

  it('formatTournamentDatesSummary deduplica, ordena e formata datas em pt-BR', () => {
    assert.equal(
      tournament.formatTournamentDatesSummary(
        [makeCat({ date: '' }), makeCat({ _id: 'c2', date: 'inválida' })],
        'Em breve',
      ),
      'Em breve',
    );
    assert.equal(
      tournament.formatTournamentDatesSummary([makeCat({ date: '2026-12-26' })]),
      '26/12',
    );
    assert.equal(
      tournament.formatTournamentDatesSummary([
        makeCat({ date: '2026-12-27' }),
        makeCat({ _id: 'c2', date: '2026-12-26' }),
        makeCat({ _id: 'c3', date: '' }),
        makeCat({ _id: 'c4', date: '2026-12-26' }),
      ]),
      '26/12 e 27/12',
    );
    assert.equal(
      tournament.formatTournamentDatesSummary([
        makeCat({ date: '2026-12-28' }),
        makeCat({ _id: 'c2', date: '2026-12-26' }),
        makeCat({ _id: 'c3', date: '2026-12-27' }),
      ]),
      '26/12, 27/12 e 28/12',
    );
  });

  it('selectFeaturedTournament prioriza in_progress > scheduled > completed > null', () => {
    const cfg = (slug) => ({
      slug,
      name: slug,
      subtitle: '',
      fallbackDatesLabel: '',
    });
    const edCompleted = tournament.buildTournamentEdition(cfg('done'), [
      makeCat({ status: 'completed' }),
    ]);
    const edScheduled = tournament.buildTournamentEdition(cfg('sched'), [
      makeCat({ status: 'registration' }),
    ]);
    const edInProgress = tournament.buildTournamentEdition(cfg('live'), [
      makeCat({ status: 'knockout' }),
    ]);

    assert.equal(
      tournament.selectFeaturedTournament([
        edCompleted,
        edScheduled,
        edInProgress,
      ]).slug,
      'live',
    );
    assert.equal(
      tournament.selectFeaturedTournament([edCompleted, edScheduled]).slug,
      'sched',
    );
    assert.equal(
      tournament.selectFeaturedTournament([edCompleted]).slug,
      'done',
    );
    assert.equal(tournament.selectFeaturedTournament([]), null);
  });

  it('extractOverviewMatches separa ao vivo, ignora BYE, prioriza prontos e mantém pareamento de slot', () => {
    const catEarlier = makeCat({
      _id: 'cEarly',
      slug: 'early',
      date: '2026-12-26',
      displayOrder: 2,
      status: 'knockout',
      matches: [
        makeMatch({ id: 'bye1', isBye: true, status: 'completed' }),
        makeMatch({
          id: 'live1',
          stage: 'knockout',
          series: 'ouro',
          round: 'qf',
          groupId: null,
          courtNumber: 2,
          scheduleSlot: 1,
          matchNumber: 2,
          status: 'in_progress',
          label: 'Série Ouro · Quartas 2',
        }),
        makeMatch({
          id: 'live2',
          stage: 'knockout',
          series: 'ouro',
          round: 'qf',
          groupId: null,
          courtNumber: 1,
          scheduleSlot: 1,
          matchNumber: 1,
          status: 'in_progress',
          label: 'Série Ouro · Quartas 1',
        }),
        makeMatch({
          id: 'pendUnready',
          stage: 'knockout',
          series: 'ouro',
          round: 'sf',
          groupId: null,
          sideAEntryIds: [],
          sideBEntryIds: [],
          matchNumber: 5,
          scheduleSlot: null,
          label: 'Série Ouro · Semifinal 1',
        }),
        makeMatch({
          id: 'pendReady2',
          stage: 'knockout',
          series: 'prata',
          round: 'qf',
          groupId: null,
          courtNumber: 2,
          scheduleSlot: 2,
          matchNumber: 4,
          label: 'Série Prata · Quartas 2',
        }),
        makeMatch({
          id: 'pendReady1',
          stage: 'knockout',
          series: 'prata',
          round: 'qf',
          groupId: null,
          courtNumber: 1,
          scheduleSlot: 2,
          matchNumber: 3,
          label: 'Série Prata · Quartas 1',
        }),
      ],
    });
    const catLater = makeCat({
      _id: 'cLate',
      slug: 'late',
      date: '2026-12-27',
      displayOrder: 1,
      status: 'groups',
      matches: [
        makeMatch({ id: 'late1', matchNumber: 1, courtNumber: 1, scheduleSlot: 1 }),
        makeMatch({ id: 'late2', matchNumber: 2, courtNumber: 2, scheduleSlot: 1 }),
        makeMatch({ id: 'late3', matchNumber: 3, courtNumber: 1, scheduleSlot: 2 }),
        makeMatch({ id: 'late4', matchNumber: 4, courtNumber: 2, scheduleSlot: 2 }),
        makeMatch({ id: 'late5', matchNumber: 5, courtNumber: 1, scheduleSlot: 3 }),
      ],
    });

    const extracted = tournament.extractOverviewMatches(
      [catLater, catEarlier],
      6,
    );
    assert.deepEqual(
      extracted.liveMatches.map((x) => x.match.id),
      ['live2', 'live1'],
    );
    assert.equal(extracted.totalPendingCount, 8);
    assert.equal(extracted.upcomingMatches.length, 6);
    assert.deepEqual(
      extracted.upcomingMatches.map((x) => x.match.id),
      ['pendReady1', 'pendReady2', 'late1', 'late2', 'late3', 'late4'],
    );
    assert.equal(
      extracted.upcomingMatches[0].contextLabel,
      'Série Prata · Quartas 1',
    );
    assert.equal(
      extracted.upcomingMatches[2].contextLabel,
      'Grupo A · Jogo 1',
    );
  });

  it('selectUpcomingMatchesByCourt e extractHomeUpcomingMatchesByCourt selecionam 1 por quadra e cobrem mata-mata/quadra única', () => {
    const caseA = [
      makeCat({
        status: 'groups',
        matches: [
          makeMatch({ id: 'q2_1', courtNumber: 2, scheduleSlot: 1, matchNumber: 2 }),
          makeMatch({ id: 'q1_1', courtNumber: 1, scheduleSlot: 1, matchNumber: 1 }),
          makeMatch({ id: 'q1_2', courtNumber: 1, scheduleSlot: 2, matchNumber: 3 }),
          makeMatch({ id: 'q2_2', courtNumber: 2, scheduleSlot: 2, matchNumber: 4 }),
        ],
      }),
    ];
    assert.deepEqual(
      tournament.extractHomeUpcomingMatchesByCourt(caseA).map((x) => x.match.id),
      ['q1_1', 'q2_1'],
    );
    const extractedA = tournament.extractOverviewMatches(
      caseA,
      Number.MAX_SAFE_INTEGER,
    );
    assert.deepEqual(
      tournament
        .selectUpcomingMatchesByCourt(extractedA.upcomingMatches)
        .map((x) => x.match.id),
      ['q1_1', 'q2_1'],
    );

    const caseKO = [
      makeCat({
        status: 'knockout',
        matches: [
          makeMatch({
            id: 'unready',
            stage: 'knockout',
            series: 'ouro',
            round: 'sf',
            groupId: null,
            courtNumber: null,
            scheduleSlot: null,
            matchNumber: 1,
            sideAEntryIds: [],
            sideBEntryIds: [],
          }),
          makeMatch({
            id: 'ko1',
            stage: 'knockout',
            series: 'ouro',
            round: 'qf',
            groupId: null,
            courtNumber: null,
            scheduleSlot: null,
            matchNumber: 2,
            label: 'Série Ouro · Quartas 1',
          }),
          makeMatch({
            id: 'ko2',
            stage: 'knockout',
            series: 'ouro',
            round: 'qf',
            groupId: null,
            courtNumber: null,
            scheduleSlot: null,
            matchNumber: 3,
            label: 'Série Ouro · Quartas 2',
          }),
          makeMatch({
            id: 'ko3',
            stage: 'knockout',
            series: 'ouro',
            round: 'qf',
            groupId: null,
            courtNumber: null,
            scheduleSlot: null,
            matchNumber: 4,
            label: 'Série Ouro · Quartas 3',
          }),
        ],
      }),
    ];
    assert.deepEqual(
      tournament
        .extractHomeUpcomingMatchesByCourt(caseKO)
        .map((x) => x.match.id),
      ['ko1', 'ko2'],
    );

    const caseSingleCourt = [
      makeCat({
        status: 'final_group',
        format: 'king_of_the_beach',
        matches: [
          makeMatch({
            id: 'fg1',
            stage: 'final_group',
            courtNumber: 1,
            scheduleSlot: 1,
            matchNumber: 1,
          }),
          makeMatch({
            id: 'fg2',
            stage: 'final_group',
            courtNumber: 1,
            scheduleSlot: 2,
            matchNumber: 2,
          }),
        ],
      }),
    ];
    assert.deepEqual(
      tournament
        .extractHomeUpcomingMatchesByCourt(caseSingleCourt)
        .map((x) => x.match.id),
      ['fg1'],
    );
  });

  it('extractCompletedPodiumHighlights extrai apenas pódios com os 3 colocados na ordem correta', () => {
    const categories = [
      makeCat({
        _id: 'kob',
        slug: 'rei-da-praia-masculino',
        name: 'Rei da Praia Masculino',
        format: 'king_of_the_beach',
        displayOrder: 4,
        status: 'completed',
        podium: {
          king: {
            first: { entryId: 'k1', displayName: 'Rei 1' },
            second: { entryId: 'k2', displayName: 'Rei 2' },
            third: { entryId: 'k3', displayName: 'Rei 3' },
          },
        },
      }),
      makeCat({
        _id: 'incomplete',
        displayOrder: 1,
        status: 'knockout',
        podium: {
          ouro: {
            first: { entryId: '1', displayName: 'A' },
            second: { entryId: '2', displayName: 'B' },
            third: null,
          },
        },
      }),
      makeCat({
        _id: 'mista-inter',
        slug: 'mista-intermediario',
        name: 'Duplas Mistas — Intermediário / Intermediário Plus',
        displayOrder: 2,
        status: 'knockout',
        podium: {
          prata: {
            first: { entryId: 'p1', displayName: 'Chico / Ana Clara Silva' },
            second: { entryId: 'p2', displayName: 'André Azevedo / Bia Miranda' },
            third: { entryId: 'p3', displayName: 'Leo Fagundes / Gabriela Rocha' },
          },
          ouro: {
            first: { entryId: 'o1', displayName: 'Dupla Ouro 1' },
            second: { entryId: 'o2', displayName: 'Dupla Ouro 2' },
            third: { entryId: 'o3', displayName: 'Dupla Ouro 3' },
          },
        },
      }),
    ];

    const highlights = tournament.extractCompletedPodiumHighlights(categories);
    assert.deepEqual(
      highlights.map((h) => `${h.key}:${h.seriesLabel}:${h.targetSection}`),
      [
        'mista-inter-ouro:Série Ouro:chaves',
        'mista-inter-prata:Série Prata:chaves',
        'kob-king:Rei da Praia:grupos',
      ],
    );
    assert.equal(highlights[1].first, 'Chico / Ana Clara Silva');
  });

  it('getTournamentPollIntervalMs adapta intervalo para ao vivo (3s), ativo (8s) e ocioso (30s)', () => {
    assert.equal(
      tournament.getTournamentPollIntervalMs([
        makeCat({ status: 'registration' }),
      ]),
      30_000,
    );
    assert.equal(
      tournament.getTournamentPollIntervalMs([
        makeCat({
          status: 'completed',
          matches: [makeMatch({ isBye: true, status: 'in_progress' })],
        }),
      ]),
      30_000,
    );
    assert.equal(
      tournament.getTournamentPollIntervalMs([makeCat({ status: 'groups' })]),
      8_000,
    );
    assert.equal(
      tournament.getTournamentPollIntervalMs([
        makeCat({
          status: 'knockout',
          matches: [makeMatch({ status: 'in_progress' })],
        }),
      ]),
      3_000,
    );
  });

  it('canScoreOverviewMatch e getPreferredCategorySection validam permissões e aba ideal', () => {
    const koCat = makeCat({ status: 'knockout', format: 'doubles_mixed' });
    assert.equal(
      tournament.canScoreOverviewMatch(
        {
          category: koCat,
          match: makeMatch({ stage: 'group' }),
          groupName: 'Grupo A',
          sideALabel: 'A',
          sideBLabel: 'B',
          contextLabel: '',
          isReady: true,
        },
        true,
      ),
      false,
    );
    assert.equal(
      tournament.canScoreOverviewMatch(
        {
          category: koCat,
          match: makeMatch({ stage: 'knockout' }),
          groupName: null,
          sideALabel: 'A',
          sideBLabel: 'B',
          contextLabel: '',
          isReady: true,
        },
        true,
      ),
      true,
    );
    assert.equal(
      tournament.canScoreOverviewMatch(
        {
          category: koCat,
          match: makeMatch({ stage: 'knockout' }),
          groupName: null,
          sideALabel: 'A',
          sideBLabel: 'B',
          contextLabel: '',
          isReady: false,
        },
        true,
      ),
      false,
    );

    assert.equal(
      tournament.getPreferredCategorySection(
        makeCat({ status: 'registration' }),
      ),
      'inscricoes',
    );
    assert.equal(
      tournament.getPreferredCategorySection(makeCat({ status: 'groups' })),
      'grupos',
    );
    assert.equal(
      tournament.getPreferredCategorySection(makeCat({ status: 'knockout' })),
      'chaves',
    );
    assert.equal(
      tournament.getPreferredCategorySection(
        makeCat({ status: 'completed', format: 'king_of_the_beach' }),
      ),
      'grupos',
    );
    assert.equal(
      tournament.getPreferredCategorySection(
        makeCat({ status: 'completed', format: 'doubles_mixed' }),
      ),
      'chaves',
    );
  });
});
