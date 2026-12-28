import { bookingUrl } from "../booking";
import Image from "next/image";
import Link from "next/link";
import { Clock, Phone, Rocket, SlidersHorizontal } from "lucide-react";

const steps = [
  {
    title: "Implementation call",
    duration: "20 minutes",
    Icon: Phone,
    description:
      "Okay, it’s a sales call. We just didn’t want to scare you. Bring your questions and a job you’ve quoted. We’ll show you how QuoteTree handles it and walk you through real client examples.",
  },
  {
    title: "We build your system",
    duration: "7–10 days",
    Icon: SlidersHorizontal,
    description:
      "Fill out a short onboarding form and send us your price book, labor rates and proposal template. Once we have everything, we’ll set up QuoteTree to price jobs the way you do.",
  },
  {
    title: "Launch call",
    duration: "25 minutes",
    Icon: Rocket,
    description:
      "We’ll build your first quote together, check the numbers and show you how to send the proposal and request a deposit. You’ll have time to ask questions before you take the next job solo.",
  },
];

export default function VslPage() {
  return (
    <main className="bg-[#fafaf5] text-black">
      <header className="mx-auto flex max-w-6xl items-center border-b border-[#d6e1d9] px-4 py-3 text-[#0c4f38] sm:px-8 sm:py-4">
        <Image src="/quotetree-icon.svg" alt="" className="mix-blend-multiply" width={64} height={53} priority />
        <span className="text-xl font-bold tracking-tight sm:text-3xl">
          QuoteTree.ai
        </span>
        <Link href="/auth/signin" className="ml-auto rounded-xl bg-[#103c31] px-4 py-2.5 font-semibold text-white hover:bg-[#116449] sm:px-10">
          Log In
        </Link>
      </header>
      <div className="text-[#102e27]">
        <div className="mx-auto max-w-6xl px-4 pt-10 text-center sm:pt-14">
          <p className="text-sm font-semibold text-[#106448]">
            For low-voltage contractors
          </p>
          <h1 className="mt-7 text-balance text-[clamp(2.25rem,5.6vw,5rem)] font-extrabold leading-[1.05] tracking-[-0.045em]">
            Automate Your Entire Sales Process<br />
            <span className="font-serif text-[1.08em] font-normal italic tracking-[-0.04em] text-[#108454]">From Quote to Invoice.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-[#303c36] sm:text-xl">
            Your AI sales assistant builds quotes, creates proposals, follows up with customers, and handles invoicing, all within a CRM customized to your business.
          </p>
          <p className="mt-7 text-3xl font-bold tracking-tight text-[#108454] sm:text-4xl">
            $297/mo <span aria-hidden="true">👇</span>
          </p>
          <figure id="walkthrough" className="mx-auto mt-6 max-w-4xl scroll-mt-6">
            <div className="rounded-2xl border border-[#d6e1d9] bg-white p-1.5 shadow-xl shadow-emerald-950/10 sm:rounded-3xl sm:p-3">
              <video
                className="aspect-video w-full rounded-xl bg-black"
                controls
                playsInline
                preload="metadata"
                poster="/quotetree-vsl.jpg"
                src="/quotetree-vsl.mp4"
                aria-label="QuoteTree walkthrough for a warehouse camera upgrade"
              />
            </div>
          </figure>
          <div className="mt-7">
            <BookingLink />
          </div>
        </div>
      </div>
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <h2 className="text-center text-[#102e27] text-3xl font-extrabold tracking-tight sm:text-5xl">
          What working with us looks like…
        </h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {steps.map(({ title, duration, description, Icon }, index) => (
            <li key={title}>
              <Icon className="mb-4 text-[#108454]" size={32} aria-hidden />
              <h3 className="text-xl font-bold">{index + 1}. {title}</h3>
              <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#0c4f38]">
                <Clock size={16} aria-hidden /> {duration}
              </p>
              <p className="mt-4 leading-7 text-[#303c36]">{description}</p>
            </li>
          ))}
        </ol>
        <div className="mt-12 text-center">
          <BookingLink />
        </div>
      </section>
      <footer className="bg-[#103c31] py-7 text-center text-sm text-emerald-100">
        © {new Date().getFullYear()} QuoteTree.ai. All rights reserved.
      </footer>
    </main>
  );
}

function BookingLink() {
  return (
    <a
      href={bookingUrl}
      className="inline-block rounded-xl bg-[#103c31] px-8 py-4 text-lg font-bold text-white hover:bg-[#116449]"
    >
      See how it works
    </a>
  );
}
