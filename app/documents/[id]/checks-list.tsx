import { CHECK_STYLES, CheckIcon } from "@/app/ui/status";
import type { Check } from "@/lib/validation";

export function ChecksList({ checks }: { checks: Check[] }) {
  const order = { error: 0, warn: 1, ok: 2 };
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <ul className="space-y-1">
      {sorted.map((c, i) => (
        <li key={i} className={`flex gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${CHECK_STYLES[c.level].row}`}>
          <span className="mt-px">
            <CheckIcon level={c.level} />
          </span>
          <span>
            <span className="font-semibold text-ink">{c.label}</span>
            <span className="text-ink-soft"> — {c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
