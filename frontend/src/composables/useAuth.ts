import { computed, reactive, readonly } from 'vue';
import {
  AUTH_TOKEN_KEY,
  authApi,
  setUnauthorizedHandler,
} from '../services/api';
import type {
  AuthUser,
  ClassLevel,
  CompleteGoogleRegistrationPayload,
  GoogleLoginResponse,
  LoginPayload,
  RegisterPayload,
  StudentGender,
  StudentWhatsAppNotificationPreferences,
} from '../types';

const state = reactive<{
  user: AuthUser | null;
  token: string | null;
  initialized: boolean;
}>({
  user: null,
  token: localStorage.getItem(AUTH_TOKEN_KEY),
  initialized: false,
});

let initPromise: Promise<void> | null = null;

function clearSession() {
  state.user = null;
  state.token = null;
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

setUnauthorizedHandler(() => {
  clearSession();
});

export function useAuth() {
  const isAuthenticated = computed(() => Boolean(state.user && state.token));
  const isAdmin = computed(() => state.user?.role === 'admin');
  const isCoach = computed(() => state.user?.role === 'coach');
  const isCoordinator = computed(() => state.user?.role === 'coordinator');
  const isStaff = computed(
    () =>
      state.user?.role === 'admin' ||
      state.user?.role === 'coach' ||
      state.user?.role === 'coordinator',
  );
  const isStudent = computed(() => state.user?.role === 'student');
  const studentId = computed(() => state.user?.studentId ?? null);
  const studentLevel = computed<ClassLevel | null>(
    () => state.user?.student?.level ?? null,
  );

  async function init(): Promise<void> {
    if (state.initialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const savedToken = localStorage.getItem(AUTH_TOKEN_KEY);
      if (!savedToken) {
        state.token = null;
        state.user = null;
        state.initialized = true;
        return;
      }

      state.token = savedToken;
      try {
        state.user = await authApi.me();
      } catch {
        clearSession();
      } finally {
        state.initialized = true;
      }
    })();

    return initPromise;
  }

  async function login(payload: LoginPayload): Promise<AuthUser> {
    const res = await authApi.login(payload);
    localStorage.setItem(AUTH_TOKEN_KEY, res.accessToken);
    state.token = res.accessToken;
    state.user = res.user;
    state.initialized = true;
    return res.user;
  }

  async function register(payload: RegisterPayload): Promise<AuthUser> {
    const res = await authApi.register(payload);
    localStorage.setItem(AUTH_TOKEN_KEY, res.accessToken);
    state.token = res.accessToken;
    state.user = res.user;
    state.initialized = true;
    return res.user;
  }

  async function loginWithGoogle(
    idToken: string,
  ): Promise<GoogleLoginResponse> {
    const res = await authApi.loginWithGoogle(idToken);
    if (res.status === 'authenticated') {
      localStorage.setItem(AUTH_TOKEN_KEY, res.accessToken);
      state.token = res.accessToken;
      state.user = res.user;
      state.initialized = true;
    }
    return res;
  }

  async function completeGoogleRegistration(
    payload: CompleteGoogleRegistrationPayload,
  ): Promise<AuthUser> {
    const res = await authApi.completeGoogleRegistration(payload);
    localStorage.setItem(AUTH_TOKEN_KEY, res.accessToken);
    state.token = res.accessToken;
    state.user = res.user;
    state.initialized = true;
    return res.user;
  }

  function setStudentWhatsAppNotifications(
    whatsappNotifications: StudentWhatsAppNotificationPreferences,
  ) {
    if (!state.user?.student) return;
    state.user = {
      ...state.user,
      student: {
        ...state.user.student,
        whatsappNotifications: { ...whatsappNotifications },
      },
    };
  }

  function setStudentGender(gender: StudentGender | null) {
    if (!state.user?.student) return;
    state.user = {
      ...state.user,
      student: {
        ...state.user.student,
        gender,
      },
    };
  }

  function logout() {
    clearSession();
  }

  return {
    state: readonly(state),
    isAuthenticated,
    isAdmin,
    isCoach,
    isCoordinator,
    isStaff,
    isStudent,
    studentId,
    studentLevel,
    init,
    login,
    register,
    loginWithGoogle,
    completeGoogleRegistration,
    setStudentWhatsAppNotifications,
    setStudentGender,
    logout,
  };
}
