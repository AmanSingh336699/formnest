import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { publicApi, type PublicApiError } from '../../api/services/public.service';
import { FormRenderer } from '../../components/renderer/FormRenderer';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuthStore } from '../../store/authStore';
import type { Form } from '../../types';

function generateIdempotencyKey(): string {
  return `pub_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
}

export function PublicFormViewPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [submitted, setSubmitted] = useState<{ message: string; branding: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const loadedAtRef = useRef<number>(Date.now());
  const startedRef = useRef(false);
  const idempotencyKey = useRef(generateIdempotencyKey()).current;

  useEffect(() => {
    if (!slug) return;
    let active = true;

    async function load(): Promise<void> {
      try {
        let f = await publicApi.getBySlug(slug as string);
        if (f.requiresAuth && !useAuthStore.getState().accessToken) {
          const restored = await publicApi.tryRestoreSession();
          if (restored) {
            f = await publicApi.getBySlug(slug as string);
          }
        }
        if (active) setForm(f);
      } catch (err) {
        if (!active) return;
        const apiErr = err as PublicApiError;
        setError({
          code: apiErr?.code ?? 'NOT_FOUND',
          message: apiErr?.message ?? "We couldn't find this form.",
        });
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  function handleFieldFocus(): void {
    if (startedRef.current || !form) return;
    startedRef.current = true;
    void publicApi.trackStart(form.id);
  }

  async function handleSubmit(answers: Record<string, unknown>): Promise<void> {
    if (!form) return;
    setSubmitting(true);
    try {
      const honeypot = answers.__honeypot;
      delete answers.__honeypot;
      const result = await publicApi.submit(
        form.id,
        {
          answers,
          loadedAt: loadedAtRef.current,
          submittedAt: Date.now(),
          email_address_verify: typeof honeypot === 'string' ? honeypot : '',
        },
        idempotencyKey,
      );
      if (result.redirectUrl) {
        window.location.href = result.redirectUrl;
        return;
      }
      setSubmitted({
        message: result.successMessage ?? 'Thanks! Your response has been recorded.',
        branding: result.branding,
      });
    } catch (err) {
      const apiErr = err as PublicApiError;
      if (apiErr?.code === 'ALREADY_SUBMITTED') {
        setForm((prev) => (prev ? { ...prev, alreadySubmitted: true } : prev));
        return;
      }
      if (apiErr?.code === 'UNAUTHORIZED') {
        setForm((prev) => (prev ? { ...prev, requiresAuth: true } : prev));
        return;
      }
      setError({
        code: apiErr?.code ?? 'SUBMIT_ERROR',
        message: apiErr?.message ?? 'Submission failed',
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-semibold text-gray-900">
            {error.code === 'FORM_CLOSED'
              ? 'This form is closed'
              : error.code === 'RESPONSE_LIMIT_REACHED'
                ? 'Response limit reached'
                : error.code === 'NOT_FOUND' || error.code === 'FORM_NOT_FOUND'
                  ? 'Form not found'
                  : 'Something went wrong'}
          </h1>
          <p className="mt-2 text-sm text-gray-500">{error.message}</p>
        </div>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (form.requiresAuth) {
    const loginPath = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-xl font-semibold text-gray-900">Sign in required</h1>
          <p className="mt-2 text-sm text-gray-600">
            This form only accepts one response per signed-in account. Please sign in to continue.
          </p>
          <Link
            to={loginPath}
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            Sign in to respond
          </Link>
        </div>
      </div>
    );
  }

  if (form.alreadySubmitted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50">
            <svg className="h-6 w-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">You&apos;ve already responded</h1>
          <p className="mt-2 text-sm text-gray-600">
            {form.settings?.alreadySubmittedMessage || 'You have already submitted a response to this form.'}
          </p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
            <svg className="h-6 w-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">Thank you!</h1>
          <p className="mt-2 text-gray-600">{submitted.message}</p>
          {submitted.branding && (
            <p className="mt-8 text-xs text-gray-400">
              Powered by{' '}
              <a href="https://formnest.com" className="text-brand-600 hover:underline" target="_blank" rel="noopener noreferrer">FormNest</a>
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <FormRenderer
        form={form}
        onSubmit={handleSubmit}
        onFieldFocus={handleFieldFocus}
        submitting={submitting}
        branding={form.settings?.showBranding !== false}
      />
    </div>
  );
}
