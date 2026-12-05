import { readonly, shallowRef } from 'vue';
import type { Router } from 'vue-router';

const _isNavigating = shallowRef(false);

export function useNavigationLoading() {
  return {
    isNavigating: readonly(_isNavigating),
  };
}

export function setupNavigationLoading(router: Router) {
  router.beforeEach(() => {
    _isNavigating.value = true;
  });

  router.afterEach(() => {
    _isNavigating.value = false;
  });

  router.onError(() => {
    _isNavigating.value = false;
  });
}
