import {
  computed,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
  type Ref,
} from 'vue';
import {
  extractErrorMessage,
  isRequestCanceled,
  tournamentsApi,
} from '../services/api';
import type { TournamentCategory } from '../types';
import {
  getTournamentPollIntervalMs,
  TOURNAMENT_IDLE_POLL_MS,
} from '../utils/tournament';

const ERROR_RETRY_POLL_MS = 15_000;

export interface UseLiveTournamentCategoriesOptions {
  paused?: Readonly<Ref<boolean>>;
  silentErrors?: boolean;
}

export function useLiveTournamentCategories(
  options: UseLiveTournamentCategoriesOptions = {},
) {
  const _categories = shallowRef<TournamentCategory[]>([]);
  const _loading = shallowRef(true);
  const _loadError = shallowRef('');

  let activeController: AbortController | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function scheduleNextPoll(delayMs: number) {
    clearPollTimer();
    if (
      disposed ||
      options.paused?.value ||
      document.visibilityState === 'hidden'
    ) {
      return;
    }
    pollTimer = setTimeout(() => {
      void fetchCategories({ background: true });
    }, delayMs);
  }

  async function fetchCategories({ background = false } = {}) {
    if (disposed) return;
    clearPollTimer();
    activeController?.abort();

    const controller = new AbortController();
    activeController = controller;

    if (!background) {
      _loading.value = true;
      _loadError.value = '';
    }

    let nextDelay = TOURNAMENT_IDLE_POLL_MS;

    try {
      const list = await tournamentsApi.listCategories(controller.signal);
      if (!controller.signal.aborted && !disposed) {
        _categories.value = list;
        _loadError.value = '';
        nextDelay = getTournamentPollIntervalMs(list);
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      nextDelay = ERROR_RETRY_POLL_MS;
      if (!options.silentErrors && activeController === controller) {
        _loadError.value = extractErrorMessage(
          err,
          'Não foi possível carregar os dados dos torneios.',
        );
      }
    } finally {
      if (activeController === controller) {
        activeController = null;
        _loading.value = false;
      }
      if (!controller.signal.aborted && !disposed) {
        scheduleNextPoll(nextDelay);
      }
    }
  }

  function handleVisibilityChange() {
    if (disposed) return;
    if (document.visibilityState === 'hidden') {
      clearPollTimer();
      activeController?.abort();
      activeController = null;
    } else if (!options.paused?.value) {
      void fetchCategories({ background: true });
    }
  }

  if (options.paused) {
    watch(options.paused, (isPaused) => {
      if (disposed) return;
      if (isPaused) {
        clearPollTimer();
      } else if (document.visibilityState !== 'hidden') {
        void fetchCategories({ background: true });
      }
    });
  }

  function replaceCategory(updated: TournamentCategory) {
    _categories.value = _categories.value.map((c) =>
      c._id === updated._id ? updated : c,
    );
  }

  onMounted(() => {
    disposed = false;
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void fetchCategories({ background: false });
  });

  onBeforeUnmount(() => {
    disposed = true;
    clearPollTimer();
    activeController?.abort();
    activeController = null;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  });

  return {
    categories: computed<readonly TournamentCategory[]>(
      () => _categories.value,
    ),
    loading: computed(() => _loading.value),
    loadError: computed(() => _loadError.value),
    refresh: () => fetchCategories({ background: false }),
    replaceCategory,
  };
}
