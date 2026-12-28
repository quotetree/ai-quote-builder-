import Image from "next/image";
import Link from "next/link";
import { ArrowDown, Clock, Phone, Rocket, SlidersHorizontal } from "lucide-react";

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

export default function QuoteTreeHome() {
  return (
    <main className="bg-white text-slate-900">
      <div className="bg-[linear-gradient(180deg,#07182d_0%,#10376a_49%,#287bc4_80%,white_100%)] text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-8 sm:py-6">
          <div className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <Image src="/quotetree-icon.svg" alt="" className="rounded-lg" width={44} height={36} priority />
            QuoteTree
          </div>
          <Link href="/auth/signin" className="rounded-xl border-2 border-sky-300 px-8 py-2 font-semibold hover:bg-white/10 sm:px-12">
            Log In
          </Link>
        </header>
        <div className="mx-auto max-w-6xl px-4 pt-10 text-center sm:pt-14">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-200 sm:text-sm">
            For low-voltage contractors
          </p>
          <h1 className="mt-5 text-balance text-[clamp(2.25rem,5.6vw,5rem)] font-extrabold leading-[1.05] tracking-[-0.045em]">
            Turn your site walk into<br />
            <span className="text-sky-300">a quote ready to send.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-blue-50 sm:text-xl">
            Tell QuoteTree AI what the job needs. It uses your parts, labor rates and margins to build a quote, draft the proposal and prepare the follow-up email.
          </p>
          <a href="#walkthrough" className="mt-7 inline-flex items-center justify-center gap-3 rounded-xl bg-gradient-to-b from-yellow-300 to-amber-200 px-8 py-4 text-lg font-bold text-slate-950 shadow-lg hover:brightness-105">
            See how it works <ArrowDown size={20} aria-hidden />
          </a>
          <figure id="walkthrough" className="mx-auto mt-9 max-w-4xl scroll-mt-6">
            <figcaption className="mb-3 text-sm font-medium sm:text-base">
              Watch a warehouse camera upgrade go from site walk to deposit in 3:46
            </figcaption>
            <div className="rounded-2xl bg-white/40 p-1.5 shadow-xl sm:rounded-3xl sm:p-3">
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
        </div>
      </div>
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <h2 className="text-center text-3xl font-extrabold tracking-tight sm:text-5xl">
          What working with us looks like…
        </h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {steps.map(({ title, duration, description, Icon }, index) => (
            <li key={title}>
              <Icon className="mb-4 text-blue-600" size={32} aria-hidden />
              <h3 className="text-xl font-bold">{index + 1}. {title}</h3>
              <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-blue-700">
                <Clock size={16} aria-hidden /> {duration}
              </p>
              <p className="mt-4 leading-7 text-slate-600">{description}</p>
            </li>
          ))}
        </ol>
      </section>
      <footer className="bg-[#07182d] py-7 text-center text-sm text-blue-100">
        © {new Date().getFullYear()} QuoteTree. All rights reserved.
      </footer>
    </main>
  );
}
