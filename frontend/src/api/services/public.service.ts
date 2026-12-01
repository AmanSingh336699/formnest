import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '../../lib/env';
import { ENDPOINTS } from '../endpoints';
import { useAuthStore } from '../../store/authStore';
import type { ApiEnvelope, Form, User } from '../../types';

const publicAxios = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  timeout: 30000,
});

publicAxios.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

publicAxios.interceptors.response.use(
  (resp) => resp,
  (error: AxiosError<ApiEnvelope<unknown>>) => {
    const status = error.response?.status;
    const errData = error.response?.data?.error;
    return Promise.reject({
      status,
      code: errData?.code,
      message: errData?.message ?? error.message,
      details: errData?.details,
      raw: error,
    });
  },
);

export interface SubmitResult {
  responseId: string;
  redirectUrl: string | null;
  successMessage: string | null;
  branding: boolean;
}

export interface PublicApiError {
  status?: number;
  code?: string;
  message?: string;
}

export const publicApi = {
  async tryRestoreSession(): Promise<boolean> {
    try {
      const resp = await axios.post<ApiEnvelope<{ accessToken: string; user: User }>>(
        `${env.apiUrl}/auth/refresh`,
        {},
        { withCredentials: true },
      );
      const token = resp.data.data?.accessToken;
      const user = resp.data.data?.user;
      if (token && user) {
        useAuthStore.getState().setSession(user, token);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  async getBySlug(slug: string): Promise<Form> {
    const { data } = await publicAxios.get<ApiEnvelope<Form>>(ENDPOINTS.publicForm(slug));
    if (!data.data) throw new Error('Form not found');
    return data.data;
  },

  async trackStart(formId: string): Promise<void> {
    await publicAxios.post(ENDPOINTS.publicStart(formId)).catch(() => undefined);
  },

  async submit(
    formId: string,
    body: {
      answers: Record<string, unknown>;
      loadedAt: number;
      submittedAt: number;
      referrer?: string;
      [key: string]: unknown;
    },
    idempotencyKey: string,
  ): Promise<SubmitResult> {
    const { data } = await publicAxios.post<ApiEnvelope<SubmitResult>>(
      ENDPOINTS.publicSubmit(formId),
      body,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
    if (!data.data) throw new Error('Submit failed');
    return data.data;
  },
};
