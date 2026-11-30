"use client";

import { CloudUpload, Loader } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { uploadDocuments } from "@/app/actions";

export function UploadZone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  function send(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    setErrors([]);
    setPending(true);
    // La liste est rafraîchie après chaque étape : on voit les documents apparaître
    // puis changer de statut un par un.
    (async () => {
      try {
        setProgress(`Réception de ${list.length} document(s)…`);
        const { ids, errors } = await uploadDocuments(form);
        setErrors(errors);
        router.refresh();
        for (const [i, id] of ids.entries()) {
          setProgress(`Lecture par l'IA — document ${i + 1} sur ${ids.length}`);
          await fetch(`/api/documents/${id}/analyze?phase=start`, { method: "POST" });
          router.refresh();
          await fetch(`/api/documents/${id}/analyze?phase=run`, { method: "POST" });
          router.refresh();
        }
      } catch (err) {
        setErrors([err instanceof Error ? err.message : String(err)]);
      } finally {
        setProgress(null);
        setPending(false);
      }
    })();
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          send(e.dataTransfer.files);
        }}
        className={`group flex w-full items-center gap-5 rounded-2xl border-2 border-dashed px-6 py-6 text-left transition-all sm:px-8 ${
          dragging
            ? "scale-[1.01] border-brand-500 bg-brand-50"
            : pending
              ? "border-brand-300 bg-brand-50/60"
              : "border-line-strong bg-surface hover:border-brand-500 hover:bg-brand-50/40"
        } ${pending ? "cursor-wait" : "cursor-pointer"}`}
      >
        <span
          className={`grid size-14 shrink-0 place-items-center rounded-2xl transition-colors ${
            pending ? "bg-brand-700 text-lime" : "bg-brand-100 text-brand-700 group-hover:bg-brand-700 group-hover:text-lime"
          }`}
        >
          {pending ? <Loader className="size-7 animate-spin" /> : <CloudUpload className="size-7" />}
        </span>
        <span className="min-w-0">
          {pending ? (
            <>
              <span className="block font-display text-lg font-semibold text-brand-800">{progress}</span>
              <span className="block text-sm text-ink-soft">
                Extraction des montants, de l&apos;IBAN et de la TVA, puis contrôles automatiques.
              </span>
            </>
          ) : (
            <>
              <span className="block font-display text-lg font-semibold text-ink">
                Déposez des factures ici, ou cliquez pour les choisir
              </span>
              <span className="block text-sm text-ink-soft">
                PDF, PNG, JPG ou WebP · 10 Mo max. · plusieurs fichiers à la fois
              </span>
            </>
          )}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) send(e.target.files);
          e.target.value = "";
        }}
      />
      {errors.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
