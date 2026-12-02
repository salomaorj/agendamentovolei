import axios, { AxiosError } from 'axios';
import type {
  Booking,
  BookingStatus,
  Court,
  CreateBookingPayload,
  CreateStudentPayload,
  DailyScheduleResponse,
  StatsResponse,
  Student,
} from '../types';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 10000,
});

export function extractErrorMessage(
  error: unknown,
  fallback = 'Ocorreu um erro inesperado. Tente novamente.',
): string {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<{ message?: string | string[] }>;
    const msg = err.response?.data?.message;
    if (Array.isArray(msg)) {
      return msg.join(' ');
    }
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
    if (err.code === 'ECONNABORTED' || !err.response) {
      return 'Não foi possível conectar ao servidor. Verifique se o backend está ativo.';
    }
  }
  return fallback;
}

export const courtsApi = {
  async list(): Promise<Court[]> {
    const { data } = await api.get<Court[]>('/courts');
    return data;
  },
  async update(id: string, payload: Partial<Court>): Promise<Court> {
    const { data } = await api.patch<Court>(`/courts/${id}`, payload);
    return data;
  },
};

export const studentsApi = {
  async list(params?: {
    search?: string;
    active?: string;
    level?: string;
  }): Promise<Student[]> {
    const { data } = await api.get<Student[]>('/students', { params });
    return data;
  },
  async create(payload: CreateStudentPayload): Promise<Student> {
    const { data } = await api.post<Student>('/students', payload);
    return data;
  },
  async update(
    id: string,
    payload: Partial<CreateStudentPayload>,
  ): Promise<Student> {
    const { data } = await api.patch<Student>(`/students/${id}`, payload);
    return data;
  },
  async remove(id: string): Promise<void> {
    await api.delete(`/students/${id}`);
  },
};

export const bookingsApi = {
  async list(params?: {
    date?: string;
    startDate?: string;
    endDate?: string;
    courtId?: string;
    studentId?: string;
    status?: BookingStatus;
  }): Promise<Booking[]> {
    const { data } = await api.get<Booking[]>('/bookings', { params });
    return data;
  },
  async getDailySchedule(date: string): Promise<DailyScheduleResponse> {
    const { data } = await api.get<DailyScheduleResponse>('/bookings/schedule', {
      params: { date },
    });
    return data;
  },
  async getStats(date?: string): Promise<StatsResponse> {
    const { data } = await api.get<StatsResponse>('/bookings/stats', {
      params: date ? { date } : undefined,
    });
    return data;
  },
  async create(payload: CreateBookingPayload): Promise<Booking> {
    const { data } = await api.post<Booking>('/bookings', payload);
    return data;
  },
  async update(
    id: string,
    payload: Partial<CreateBookingPayload>,
  ): Promise<Booking> {
    const { data } = await api.patch<Booking>(`/bookings/${id}`, payload);
    return data;
  },
  async updateStatus(id: string, status: BookingStatus): Promise<Booking> {
    const { data } = await api.patch<Booking>(`/bookings/${id}/status`, {
      status,
    });
    return data;
  },
  async remove(id: string): Promise<void> {
    await api.delete(`/bookings/${id}`);
  },
};
