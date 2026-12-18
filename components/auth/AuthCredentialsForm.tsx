"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { trackEvent } from "@/lib/analytics/posthog";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

interface AuthCredentialsFormProps {
  initialMode?: "signin" | "signup";
  mode?: "signin" | "signup";
  onModeChange?: (mode: "signin" | "signup") => void;
  onSuccess: () => void | Promise<void>;
}

export function AuthCredentialsForm({
  initialMode = "signin",
  mode: controlledMode,
  onModeChange,
  onSuccess,
}: AuthCredentialsFormProps) {
  const [internalMode, setInternalMode] = useState<"signin" | "signup">(
    initialMode
  );
  const mode = controlledMode ?? internalMode;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (next: "signin" | "signup") => {
    setInternalMode(next);
    onModeChange?.(next);
    setErrorMessage(null);
    setInfoMessage(null);
  };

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
        switchMode("signin");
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
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#09090B] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          onClick={() => switchMode("signup")}
          className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            mode === "signup"
              ? "border border-white/[0.12] bg-[#141418] text-white"
              : "border border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Create account
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          onClick={() => switchMode("signin")}
          className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            mode === "signin"
              ? "border border-white/[0.12] bg-[#141418] text-white"
              : "border border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Sign in
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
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
            className="w-full rounded-xl border border-white/[0.10] bg-[#09090B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password-input"
            className="block text-xs font-medium text-zinc-300"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="auth-password-input"
              type={showPassword ? "text" : "password"}
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-xl border border-white/[0.10] bg-[#09090B] py-2.5 pr-14 pl-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3.5 text-[11.5px] font-medium text-zinc-500 transition-colors hover:text-zinc-200 focus-visible:text-zinc-200 focus-visible:outline-none"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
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
          className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-60"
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
