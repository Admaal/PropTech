"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DEMO_ACCOUNTS, DEMO_DAILY_ANALYSIS_LIMIT } from "@/lib/demo-mode";
import { Icon } from "@/components/icons";
import {
  alertErrorClasses,
  alertWarningClasses,
  btnPrimaryClasses,
} from "@/lib/ui-styles";

const spinnerClasses =
  "inline-block h-4 w-4 shrink-0 border-2 border-current border-t-transparent motion-safe:animate-spin";

interface LoginFormProps {
  demoEnabled: boolean;
  apiReady?: boolean;
}

export function LoginForm({ demoEnabled, apiReady = true }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);

  async function signIn(loginEmail: string, loginPassword: string) {
    setError(null);
    setLoading(true);
    setLoadingEmail(null);

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Error de red al iniciar sesión");
    } finally {
      setLoading(false);
      setLoadingEmail(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await signIn(email, password);
  }

  async function handleDemoLogin(demoEmail: string) {
    if (!demoEnabled) {
      setError(
        "Falta DEMO_USER_PASSWORD en el servidor (Vercel env o apps/web/.env.local).",
      );
      return;
    }

    setError(null);
    setLoading(true);
    setLoadingEmail(demoEmail);
    setEmail(demoEmail);

    try {
      const res = await fetch("/api/demo-login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!res.ok) {
        setError(body.error ?? "Error al iniciar sesión demo");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Error de red al iniciar sesión demo");
    } finally {
      setLoading(false);
      setLoadingEmail(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div className="board divide-y divide-board-rule">
          {DEMO_ACCOUNTS.map((account) => {
            const [accountName, agency] = account.label.split(" — ");
            return (
              <button
                key={account.id}
                type="button"
                disabled={loading || !demoEnabled || !apiReady}
                aria-label={account.label}
                aria-busy={loadingEmail === account.email}
                onClick={() => void handleDemoLogin(account.email)}
                className="flex min-h-20 w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-board-2 focus-visible:-outline-offset-4 active:bg-board-rule disabled:cursor-not-allowed disabled:opacity-55"
              >
                {loadingEmail === account.email ? (
                  <span className="inline-flex items-center gap-3 font-extrabold">
                    <span className={spinnerClasses} aria-hidden="true" />
                    <span>Accediendo…</span>
                  </span>
                ) : (
                  <span>
                    <span className="block text-lg leading-tight font-extrabold">
                      {agency}
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {accountName}
                    </span>
                  </span>
                )}
                <Icon name="right" />
              </button>
            );
          })}
        </div>
        <p className="text-sm text-muted">
          Demo pública: máximo {DEMO_DAILY_ANALYSIS_LIMIT} análisis de IA al día
          por organización.
        </p>
        {!demoEnabled && (
          <p className={alertWarningClasses}>
            Configura DEMO_USER_PASSWORD en el servidor (no uses NEXT_PUBLIC_*)
          </p>
        )}
        {error && (
          <p className={alertErrorClasses} role="alert">
            {error}
          </p>
        )}
      </div>

      <details className="border-t-2 border-edge pt-4">
        <summary className="text-sm font-medium hover:text-accent active:text-ink-2">
          Iniciar sesión manualmente
        </summary>
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <p className={alertErrorClasses}>{error}</p>}
          <div>
            <label htmlFor="email" className="field-label">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="password" className="field-label">
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            aria-busy={loading && loadingEmail === null}
            className={`w-full ${btnPrimaryClasses}`}
          >
            {loading && loadingEmail === null ? (
              <>
                <span className={spinnerClasses} aria-hidden="true" />
                <span>Entrando…</span>
              </>
            ) : (
              "Iniciar sesión"
            )}
          </button>
        </form>
      </details>
    </div>
  );
}
