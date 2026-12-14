// 画面で共通に使う小さな部品
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { CLUB_LIMITS, type ClubLimit } from "../../game";
import { errorMessage } from "../../shared/messages";

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-8">{children}</main>;
}

/**
 * 画面の上の濃紺の帯。Page の中の最初に置き、左右いっぱいまで広げる。
 * eyebrow は帯の上の小さな文字（ブランド名など）、aside は右上に出すもの
 */
export function Masthead({
  title,
  eyebrow = null,
  aside,
  children,
}: {
  title: ReactNode;
  eyebrow?: string | null;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="-mx-4 -mt-8 border-b border-hairline bg-ink px-4 pt-6 pb-5 text-white">
      {(eyebrow || aside) && (
        <div className="mb-1 flex items-baseline justify-between gap-2">
          {eyebrow && <p className="text-sm text-ink-sub">{eyebrow}</p>}
          {aside && <div className="ml-auto text-sm text-ink-sub">{aside}</div>}
        </div>
      )}
      <h1 className="text-2xl font-bold text-balance">{title}</h1>
      {children && <div className="mt-2 text-sm text-ink-sub">{children}</div>}
    </header>
  );
}

// 主なボタンは黄緑の地に濃紺の文字。押せないときは灰色にする
const BUTTON_VARIANTS = {
  primary: "bg-volt text-ink hover:bg-volt/85 disabled:bg-ink-line disabled:text-ink-mute",
  secondary: "bg-ink-2 text-white ring-1 ring-hairline ring-inset hover:bg-ink-3 disabled:text-ink-mute",
};

export function Button({
  className = "",
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON_VARIANTS }) {
  return (
    <button
      className={`rounded-lg px-5 py-3 font-bold transition-[background-color,color,transform] duration-150 ease-out-quint motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 ${BUTTON_VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

/**
 * 閉じ方（HTML の closedby 属性と同じ値）。
 * any：Esc・戻る操作・外側のタップで閉じる／closerequest：Esc・戻る操作だけ／none：閉じられない（演出中など）
 */
export type ClosedBy = "any" | "closerequest" | "none";

/**
 * ネイティブの <dialog> をモーダルで開く（showModal）。表示している間だけ描画する使い方をする。
 * フォーカスの閉じ込め・背面の操作不可・Esc はブラウザに任せる。
 * 閉じるボタンは <form method="dialog"> の中に置くと、閉じたあとに onClose が呼ばれ、フォーカスも元のボタンに戻る。
 * 開いたときに最初にフォーカスする要素には data-autofocus を付ける（なければ最初のボタンなど）
 */
export function Dialog({
  onClose,
  closedBy = "any",
  labelledBy,
  className = "",
  children,
}: {
  onClose?: () => void;
  closedBy?: ClosedBy;
  /** 見出しの id（aria-labelledby） */
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.setAttribute("closedby", closedBy);
    // Strict Mode で2回呼ばれても開き直さない。
    // 閉じるときに close() は呼ばない（取り外せばブラウザが閉じる。close イベントで親の状態が変わるのを防ぐ）
    if (!dialog.open) {
      dialog.showModal();
      // React の autoFocus は HTML の autofocus 属性にならないので、最初のフォーカスは data-autofocus で指定する
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }

    // closedby="any" に対応していないブラウザ（Safari など）では、外側で押して外側で離したら閉じる
    if (closedBy !== "any" || "closedBy" in HTMLDialogElement.prototype) return;
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const down = (e: PointerEvent) => (pressedOutside = e.target === dialog && outside(e));
    const up = (e: PointerEvent) => {
      if (pressedOutside && e.target === dialog && outside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", down);
    dialog.addEventListener("pointerup", up);
    return () => {
      dialog.removeEventListener("pointerdown", down);
      dialog.removeEventListener("pointerup", up);
    };
  }, [closedBy]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      // React は close・cancel を親にも伝えるので、中に重ねたダイアログ（確認など）のものは無視する
      onClose={(e) => e.target === e.currentTarget && onClose?.()}
      // closedby="none" に対応していないブラウザでも、Esc で閉じないようにする
      onCancel={(e) => e.target === e.currentTarget && closedBy === "none" && e.preventDefault()}
      className={className}
    >
      {children}
    </dialog>
  );
}

/** 取り消せない操作の前の確認（window.confirm の代わり）。安全な「やめる」に最初のフォーカスを置く */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Dialog onClose={onClose} closedBy="closerequest" labelledBy={titleId} className={SHEET_CLASS}>
      <form method="dialog" className="flex flex-col gap-3">
        <h2 id={titleId} className="font-bold">
          {title}
        </h2>
        <div className="text-sm text-ink-sub">{children}</div>
        <button
          onClick={onConfirm}
          className="rounded-lg bg-rose-600 px-5 py-3 font-bold text-white transition-colors duration-150 hover:bg-rose-700"
        >
          {confirmLabel}
        </button>
        <Button variant="secondary" data-autofocus>
          やめる
        </Button>
      </form>
    </Dialog>
  );
}

/** 画面の下から出るシート型のダイアログの見た目 */
export const SHEET_CLASS =
  "mx-auto mt-auto mb-0 w-full max-w-md rounded-t-2xl border-t border-hairline bg-ink-2 p-4 pb-6 text-white backdrop:bg-ink/60";

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-rose-300">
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
    <footer className="mt-auto flex flex-col gap-1 pt-6 text-center text-xs text-ink-mute">
      <p>非公式のファンアプリです。プレミアリーグおよび各クラブとは関係ありません。</p>
      <p>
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
      </p>
    </footer>
  );
}
