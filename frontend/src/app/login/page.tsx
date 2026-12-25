"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Brain,
  Mail,
  Lock,
  Loader2,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      if (isSignup) {
        const { data, error } =
          await supabase.auth.signUp({
            email: email.trim(),
            password,
          });

        if (error) throw error;

        if (data.session) {
          router.replace("/ai");
        } else {
          setMessage(
            "Account created. Check your email to confirm your account, then log in."
          );
          setIsSignup(false);
        }
      } else {
        const { error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

        if (error) throw error;

        router.replace("/ai");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Authentication failed."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">

      <div className="w-full max-w-md">

        {/* Logo */}

        <div className="flex flex-col items-center mb-8">

          <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-4">
            <Brain className="w-8 h-8 text-cyan-400" />
          </div>

          <h1 className="text-3xl font-bold text-white">
            MediMind AI
          </h1>

          <p className="text-slate-400 text-sm mt-2 text-center">
            Healthcare Intelligence Platform
          </p>

        </div>

        {/* Authentication Card */}

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">

          <h2 className="text-2xl font-semibold text-white">
            {isSignup ? "Create Account" : "Welcome Back"}
          </h2>

          <p className="text-sm text-slate-400 mt-2 mb-7">
            {isSignup
              ? "Create your account to access MediMind AI."
              : "Sign in to continue to your workspace."}
          </p>

          <form
            onSubmit={handleSubmit}
            className="space-y-5"
          >

            {/* Email */}

            <div>
              <label className="text-sm text-slate-300">
                Email Address
              </label>

              <div className="relative mt-2">

                <Mail className="absolute left-3 top-3.5 w-5 h-5 text-slate-500" />

                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) =>
                    setEmail(e.target.value)
                  }
                  placeholder="Enter your email"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-3 pl-11 pr-4 text-white outline-none focus:border-cyan-500"
                />

              </div>
            </div>

            {/* Password */}

            <div>
              <label className="text-sm text-slate-300">
                Password
              </label>

              <div className="relative mt-2">

                <Lock className="absolute left-3 top-3.5 w-5 h-5 text-slate-500" />

                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={
                    isSignup
                      ? "new-password"
                      : "current-password"
                  }
                  value={password}
                  onChange={(e) =>
                    setPassword(e.target.value)
                  }
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-3 pl-11 pr-4 text-white outline-none focus:border-cyan-500"
                />

              </div>
            </div>

            {/* Error */}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400"
              >
                {error}
              </div>
            )}

            {/* Success */}

            {message && (
              <div
                role="status"
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-400"
              >
                {message}
              </div>
            )}

            {/* Submit */}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 py-3 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  {isSignup
                    ? "Create Account"
                    : "Sign In"}

                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>

          </form>

          {/* Switch Mode */}

          <div className="mt-6 text-center text-sm text-slate-400">

            {isSignup
              ? "Already have an account?"
              : "Don't have an account?"}

            <button
              type="button"
              onClick={() => {
                setIsSignup(!isSignup);
                setError("");
                setMessage("");
              }}
              className="ml-2 font-medium text-cyan-400 hover:text-cyan-300"
            >
              {isSignup ? "Sign In" : "Sign Up"}
            </button>

          </div>

        </div>

        {/* Footer */}

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-500">

          <ShieldCheck className="w-4 h-4" />

          Experimental healthcare intelligence platform

        </div>

      </div>

    </div>
  );
}