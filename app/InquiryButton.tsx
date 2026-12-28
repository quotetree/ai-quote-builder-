"use client";

import { bookingUrl } from "./booking";

import { useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";

const fields = [
  { name: "full_name", label: "Name", type: "text", autoComplete: "name" },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "company_name", label: "Company name", type: "text", autoComplete: "organization" },
];

const buttonStyle = "rounded-xl bg-[#103c31] px-8 py-4 text-lg font-bold text-white hover:bg-[#116449] disabled:opacity-60";

export default function InquiryButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const [progress, setProgress] = useState(50);

  function updateProgress(event: FormEvent<HTMLFormElement>) {
    const required = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input[required]"));
    const complete = required.filter(input => input.value.trim() && input.validity.valid);
    setProgress(50 + Math.round(50 * complete.length / required.length));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const details = Object.fromEntries(new FormData(form));
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/trial-inquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, source: "homepage" }),
      });
      if (response.status === 400) {
        setError("Please check your name, phone number and email and try again.");
        return;
      }
      if (!response.ok || !(await response.json()).success) throw new Error();
      form.reset();
      setProgress(50);
      if (dialog.current?.open) {
        dialog.current.close();
        window.location.assign(bookingUrl);
      }
    } catch {
      setError("We couldn’t save your details. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" className={buttonStyle}
        onClick={() => dialog.current?.showModal()}>
        See how it works
      </button>
      <dialog ref={dialog} aria-labelledby={title}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-[#fafaf5] p-6 text-left text-[#102e27] shadow-2xl backdrop:bg-[#062e22]/60 sm:p-8">
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}
          className="absolute right-3 top-3 rounded-full p-2 hover:bg-emerald-100">
          <X size={21} aria-hidden />
        </button>
        <h2 id={title} className="px-5 text-balance text-center text-2xl font-bold tracking-tight">Make your next hire an AI assistant</h2>
        <p className="mt-2 text-balance text-center text-sm text-[#303c36]">Share your details so QuoteTree can follow up with you about the demo.</p>
        <div role="progressbar" aria-label="Demo request progress" aria-valuenow={progress}
          className="mt-5 h-6 overflow-hidden rounded-full bg-[#e4e7e4]">
          <div className="flex h-full items-center justify-center rounded-full bg-[#108454] text-xs font-bold text-white motion-safe:transition-[width]"
            style={{
              width: progress + "%",
              backgroundImage: "repeating-linear-gradient(135deg, transparent 0 9px, #0002 9px 18px)",
            }}>
            {progress}%
          </div>
        </div>
        <form onChange={updateProgress} onSubmit={submit} className="mt-5 space-y-4">
          {fields.map(({ label, ...field }) => (
            <label key={field.name} className="block text-sm font-semibold">
              {label}{field.name === "company_name" && <span className="font-normal"> (optional)</span>}
              <input {...field} required={field.name !== "company_name"}
                maxLength={254} readOnly={pending}
                pattern={field.type === "tel" ? "(?:[^0-9]*[0-9]){7}.*" : undefined}
                title={field.type === "tel" ? "Enter at least 7 digits" : undefined}
                className="mt-1 block w-full rounded-lg border border-[#b8c9c0] bg-white px-3 py-2 text-base font-normal text-black focus:outline-emerald-700" />
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          <button type="submit" disabled={pending} className={buttonStyle + " w-full"}>
            {pending ? "Submitting…" : "Submit to continue"}
          </button>
        </form>
      </dialog>
    </>
  );
}
