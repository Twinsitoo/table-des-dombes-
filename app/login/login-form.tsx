"use client";

import { useActionState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { signIn, type LoginState } from "./actions";

const inputCls =
  "h-11 w-full rounded-xl border border-input bg-foreground/[0.03] px-3.5 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-brand/60 focus-visible:ring-3 focus-visible:ring-brand/20";

export function LoginForm({ next, disabled }: { next?: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Email</span>
        <input name="email" type="email" autoComplete="email" required disabled={disabled} className={inputCls} placeholder="prenom@latabledesdombes.fr" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Mot de passe</span>
        <input name="password" type="password" autoComplete="current-password" required disabled={disabled} className={inputCls} />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg border border-alert/30 bg-alert/10 px-3 py-2 text-sm text-alert">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || disabled}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-primary-foreground shadow-[0_8px_30px_-10px_var(--brand)] transition hover:brightness-110 disabled:opacity-50"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
        Se connecter
      </button>
    </form>
  );
}
