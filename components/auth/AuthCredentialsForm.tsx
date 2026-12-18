"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { trackEvent } from "@/lib/analytics/posthog";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

interface AuthCredentialsFormProps {
  initialMode?: "signin" | "signup";
  onSuccess: () => void | Promise<void>;
}

export function AuthCredentialsForm({
  initialMode = "signin",
  onSuccess,
}: AuthCredentialsFormProps) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("Password must be at least 6 characters.");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage(
        "Supabase authentication is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    setSubmitting(true);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          setSubmitting(false);
          return;
        }

        if (data.session) {
          await onSuccess();
          trackEvent("user_signed_up");
          setSubmitting(false);
          return;
        }

        setInfoMessage(
          "Account created. Check your inbox to confirm your email, then sign in."
        );
        setMode("signin");
        setSubmitting(false);
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        setSubmitting(false);
        return;
      }

      await onSuccess();
      trackEvent("user_signed_in");
      setSubmitting(false);
    } catch {
      setErrorMessage("Unable to reach authentication service. Try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#111114] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          onClick={() => {
            setMode("signup");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            mode === "signup"
              ? "border border-white/[0.12] bg-[#18181B] text-white"
              : "border border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Create account
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          onClick={() => {
            setMode("signin");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            mode === "signin"
              ? "border border-white/[0.12] bg-[#18181B] text-white"
              : "border border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Sign in
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <label
            htmlFor="auth-email-input"
            className="block text-xs font-medium text-zinc-300"
          >
            Email
          </label>
          <input
            id="auth-email-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="founder@company.com"
            className="w-full rounded-xl border border-white/[0.12] bg-[#09090B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password-input"
            className="block text-xs font-medium text-zinc-300"
          >
            Password
          </label>
          <input
            id="auth-password-input"
            type="password"
            autoComplete={
              mode === "signup" ? "new-password" : "current-password"
            }
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            className="w-full rounded-xl border border-white/[0.12] bg-[#09090B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
          />
        </div>

        {errorMessage && (
          <p role="alert" className="text-xs text-amber-300/95">
            {errorMessage}
          </p>
        )}

        {infoMessage && (
          <p role="status" className="text-xs text-emerald-300">
            {infoMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>
            {submitting
              ? mode === "signup"
                ? "Creating account..."
                : "Signing in..."
              : mode === "signup"
                ? "Create Free Account"
                : "Sign in to FindLeads.dev"}
          </span>
        </button>
      </form>
    </div>
  );
}
