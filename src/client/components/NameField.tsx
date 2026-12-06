import { NAME_MAX_LENGTH } from "../../game";

/** 名前の入力欄（ルーム作成・参加で共通） */
export function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-bold text-slate-700">あなたの名前</span>
      <input
        className="rounded-lg border border-slate-300 px-3 py-3 text-base focus:border-emerald-500 focus:outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="nickname"
        placeholder={`${NAME_MAX_LENGTH}文字まで`}
        required
      />
    </label>
  );
}
