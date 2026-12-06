// 画面で共通に使う小さな部品
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { CLUB_LIMITS, type ClubLimit } from "../../game";
import { errorMessage } from "../../shared/messages";

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-8">{children}</main>;
}

const BUTTON_VARIANTS = {
  primary: "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 disabled:bg-slate-300 disabled:shadow-none",
  secondary: "bg-white text-emerald-700 ring-1 ring-emerald-600 hover:bg-emerald-50 disabled:text-slate-400 disabled:ring-slate-300",
};

export function Button({
  className = "",
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON_VARIANTS }) {
  return (
    <button
      className={`rounded-lg px-4 py-3 font-bold transition disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-red-600">
      {error === "network" ? "通信に失敗しました。電波の状態を確認してください" : errorMessage(error)}
    </p>
  );
}

export function clubLimitLabel(limit: ClubLimit): string {
  return limit === null ? "なし" : `${limit}人まで`;
}

export const CLUB_LIMIT_OPTIONS = CLUB_LIMITS.map((value) => ({ value, label: clubLimitLabel(value) }));

/** データの出典（Wikipedia は CC BY-SA 4.0、ロゴは TheSportsDB の規約による。SPEC §6.3） */
export function Credits() {
  return (
    <footer className="mt-auto pt-6 text-center text-xs text-slate-400">
      選手データ：
      <a className="underline" href="https://en.wikipedia.org/" target="_blank" rel="noreferrer">
        Wikipedia
      </a>
      （
      <a
        className="underline"
        href="https://creativecommons.org/licenses/by-sa/4.0/deed.ja"
        target="_blank"
        rel="noreferrer"
      >
        CC BY-SA 4.0
      </a>
      ）／クラブロゴ：
      <a className="underline" href="https://www.thesportsdb.com/" target="_blank" rel="noreferrer">
        TheSportsDB
      </a>
    </footer>
  );
}
