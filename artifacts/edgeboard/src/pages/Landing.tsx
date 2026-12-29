import { Link } from "wouter"
import { Layers, Lock, Eye, Timer, Receipt, ArrowRight, ArrowUpRight, ArrowDownRight, Flame, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

// Draft A landing, approved Dec 23, 2026, signup energy added Dec 27, 2026.
// Truth rules: approved pricing test shown with checkout closed (PR #17),
// fictional mock labeled inside the card, ritual beats that are not shipped
// yet carry a status label, harm line on the page, no picks or tout language.

const BEATS = [
  { icon: Lock, title: "LOCK THE WHY", status: "Live in beta", text: "Write the rationale and 1-10 conviction before kickoff. Once it settles, the why is locked for good. Corrections append, they never rewrite." },
  { icon: Eye, title: "REVEAL AT START", status: "Crew ritual, building", text: "Your crew sees the read when the game starts, not after you know how it ended. Amounts stay hidden, rationale stays private unless you share it." },
  { icon: Timer, title: "HALFTIME SOUND", status: "Crew ritual, building", text: "Mid-game check on the decision, not the score. Sound or flawed, called while it still stings." },
  { icon: Receipt, title: "MONDAY RECEIPTS", status: "Live in beta", text: "Weekly recap grades the calls, names the leak, and crowns Sharpest Read and Discipline Run. Never richest, never hottest." },
]

function DashboardMock() {
  return (
    <div className="relative w-full max-w-3xl overflow-hidden rounded-xl border border-primary/40 bg-card/80 text-left shadow-[0_0_80px_-20px_hsl(var(--primary)/0.4)]" data-testid="card-demo-mock">
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-tr from-primary/5 to-transparent" />
      <div className="relative z-10 flex items-center gap-2 border-b border-border/60 bg-background/50 px-4 py-2.5 backdrop-blur-sm">
        <span className="h-2.5 w-2.5 rounded-full bg-destructive/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-yellow-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-green-500/70" />
        <span className="ml-3 text-[10px] uppercase tracking-widest text-muted-foreground">tiltcheck // dashboard</span>
        <span className="ml-auto rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-primary" data-testid="text-mock-fictional">
          Fictional demo data
        </span>
      </div>
      <div className="relative z-10 space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-2" data-testid="receipt-theatre">
          <span className="rotate-[-2deg] rounded border-2 border-primary px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-primary motion-safe:transition-transform">Locked before kickoff</span>
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Fictional receipt · Best Pass · Sound Loss · Sharpest Read</span>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "DECISIONS GRADED (FICTIONAL)", value: "40", accent: "text-foreground" },
            { label: "PASSES COUNTED (FICTIONAL)", value: "7", accent: "text-green-500" },
            { label: "REASONING GRADE (FICTIONAL)", value: "B+", accent: "text-primary" },
          ].map((s) => (
            <div key={s.label} className="rounded-lg border border-border/60 bg-background/60 p-3">
              <p className="text-[9px] tracking-widest text-muted-foreground md:text-[10px]">{s.label}</p>
              <p className={`mt-1 text-lg font-bold md:text-2xl ${s.accent}`}>{s.value}</p>
            </div>
          ))}
        </div>
        <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/10 p-3">
          <Flame className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-xs leading-relaxed md:text-sm">
            <span className="font-bold text-primary">LEAK DETECTED (FICTIONAL):</span> 3 late-night locks graded flawed this month. Process count, not a profit claim.
          </p>
        </div>
        <div className="space-y-2">
          {[
            { pick: "Knicks -3.5", conf: 8, result: "won", note: "Rest spot. Sound read (fictional)", up: true },
            { pick: "Sox ML +140", conf: 4, result: "lost", note: "Chased the early slate. Graded: tilt (fictional)", up: false },
            { pick: "Chiefs u47.5", conf: 7, result: "won", note: "Weather + pace. Sound read (fictional)", up: true },
          ].map((b) => (
            <div key={b.pick} className="flex items-center gap-3 rounded-lg border border-border/60 bg-background/60 px-3 py-2.5">
              {b.up ? <ArrowUpRight className="h-4 w-4 shrink-0 text-green-500" /> : <ArrowDownRight className="h-4 w-4 shrink-0 text-destructive" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold md:text-sm">{b.pick}</p>
                <p className="truncate text-[10px] text-muted-foreground md:text-xs">{b.note}</p>
              </div>
              <div className="hidden items-center gap-1 sm:flex" aria-hidden>
                {Array.from({ length: 10 }).map((_, i) => (
                  <span key={i} className={`h-3 w-1 rounded-sm ${i < b.conf ? "bg-primary" : "bg-muted"}`} />
                ))}
              </div>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider md:text-[10px] ${b.up ? "bg-green-500/15 text-green-500" : "bg-destructive/15 text-destructive"}`}>{b.result}</span>
            </div>
          ))}
        </div>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/70">Invented crew, invented receipts. The grading is the real product.</p>
      </div>
    </div>
  )
}

export default function Landing() {
  return (
    <div className="dark flex min-h-[100dvh] flex-col bg-background font-mono text-foreground">
      <header className="flex items-center justify-between border-b border-border/60 px-6 py-4">
        <div className="flex items-center gap-2 font-bold tracking-tight text-primary">
          <Layers className="h-5 w-5" />
          <span>TILTCHECK</span>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm" data-testid="button-header-signup">
            <Link href="/sign-up">Claim your seat</Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative flex flex-col items-center overflow-hidden px-6 pb-10 pt-14 text-center">
          <div className="relative mb-6 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs uppercase tracking-widest text-primary">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full motion-safe:animate-ping rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            Private beta · seats open · no-login demo
          </div>

          <h1 className="relative max-w-4xl text-4xl font-bold leading-tight tracking-tight md:text-6xl">
            You do not have a picks problem.
            <br />
            You have a <span className="text-primary text-glow-primary">tilt problem.</span>
          </h1>

          <p className="relative mt-6 max-w-2xl text-lg font-bold leading-relaxed md:text-xl" data-testid="text-draft-a-subhead">
            Lock your why before kickoff. Grade the decision after. Bring receipts to your crew.
          </p>
          <p className="relative mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
            TiltCheck is the decision journal for bettors who are done lying to themselves. No picks sold, no winners predicted. Your rationale, conviction, and mistakes go on tape, so a lucky win cannot hide a bad call.
          </p>

          <div className="relative mt-10 flex flex-col items-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="gap-2 px-10 text-base font-bold shadow-[0_0_40px_-8px_hsl(var(--primary)/0.7)]" data-testid="button-hero-signup">
              <Link href="/sign-up">
                Claim your seat
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="gap-2 border-primary/30 px-8 text-base text-primary hover:bg-primary/10" data-testid="button-hero-demo">
              <Link href="/demo">Walk the demo first</Link>
            </Button>
          </div>

          <p className="relative mt-4 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground" data-testid="text-trust-line">
            <ShieldCheck className="h-4 w-4 text-primary" />
            No picks. No touts. No affiliate steering. Amounts hidden by default.
          </p>
          <p className="relative mt-2 text-xs text-muted-foreground/70">
            Beta open. Demo needs no account and uses fictional data. Manual logging, export your tape anytime.
          </p>
        </section>

        <section className="flex justify-center px-4 pb-16">
          <DashboardMock />
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-16">
          <h2 className="text-center text-xs uppercase tracking-[0.3em] text-muted-foreground">The ritual</h2>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
            {BEATS.map((b) => (
              <div key={b.title} className="rounded-lg border border-border/60 bg-card p-5">
                <b.icon className="h-5 w-5 text-primary" />
                <h3 className="mt-3 text-sm font-bold tracking-widest">{b.title}</h3>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-primary/80">{b.status}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.text}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-center text-sm font-bold" data-testid="text-crew-line">
            A private room for friends who roast the rationale, not the bankroll.
          </p>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-16" data-testid="section-pricing">
          <h2 className="text-center text-xs uppercase tracking-[0.3em] text-muted-foreground">Founding pricing test</h2>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-2">
            <div className="rounded-lg border border-border/60 bg-card p-5">
              <h3 className="text-sm font-bold tracking-widest">FOUNDING PRO</h3>
              <p className="mt-2 text-2xl font-bold">$12/month <span className="text-sm font-normal text-muted-foreground">or $99/year</span></p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Capped founding offer: $70/year for the first 25 paid users or first 5 crews.</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-card p-5">
              <h3 className="text-sm font-bold tracking-widest">CREW</h3>
              <p className="mt-2 text-2xl font-bold">$39/month</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Founding crew admin pays, up to 8 members. Amounts stay hidden, process stays loud.</p>
            </div>
          </div>
          <p className="mt-4 text-center text-xs font-bold uppercase tracking-widest text-muted-foreground" data-testid="text-checkout-closed">
            Checkout is not open yet. No charge today.
          </p>
        </section>

        <section className="border-t border-border/60 bg-card/40">
          <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-16 text-center">
            <h2 className="max-w-2xl text-2xl font-bold leading-snug tracking-tight md:text-4xl">
              Your next bet already has a why.
              <br />
              <span className="text-primary">Write it down before kickoff.</span>
            </h2>
            <p className="mt-4 max-w-lg text-sm text-muted-foreground">
              Log it, settle it, grade it. Three plays in, your own tape starts talking back. Claim a seat in the beta, or walk the fictional demo in two minutes.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="gap-2 px-10 text-base font-bold shadow-[0_0_40px_-8px_hsl(var(--primary)/0.7)]" data-testid="button-footer-signup">
                <Link href="/sign-up">
                  Claim your seat
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-primary/30 px-8 text-base text-primary hover:bg-primary/10" data-testid="button-footer-demo">
                <Link href="/demo">Walk the demo</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 px-6 py-5 text-xs text-muted-foreground/70">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
          <span>TILTCHECK // decision tracking for people who grade their own homework</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="transition-colors hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">Terms</Link>
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-5xl text-center leading-relaxed" data-testid="text-harm-line">
          21+. TiltCheck does not take bets and does not sell picks. If betting stops being fun, call or text <a href="tel:1800MYRESET" className="font-bold text-primary underline">1-800-MY-RESET</a> for free, confidential help, 24/7.
        </p>
      </footer>
    </div>
  )
}
