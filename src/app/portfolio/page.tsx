import { Activity, ArrowDownRight, ArrowUpRight, Check, Cpu, Database, ExternalLink, FileText, GitBranch, Play, ShieldCheck, Sparkles, Timer, Workflow } from "lucide-react";
import Link from "next/link";
import { Panel, PageHeader } from "@/components/ui-bits";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const criteria = [
  ["Three real projects", "FlowPilot, MarketLens and Northstar are independently runnable."],
  ["Demo, video and docs", "Embedded live demos, a short portfolio film, runbooks and technical notes."],
  ["Python, APIs and data", "Two no-dependency Python products with real JSON endpoints and processing."],
  ["Automated tests and failures", "Node + Python unit tests cover behavior, boundaries and recovery paths."],
  ["Clean repo, independent setup", "Per-project run commands; Compose for FlowPilot; CI runs all quality gates."],
  ["Scope and estimates", "Time-boxed deliverables and acceptance criteria are published."],
  ["Specific technical proposal", "A solution proposal is tailored to a lead-to-CRM automation scenario."],
  ["Security and quality", "SSRF controls, request limits, privacy boundaries, error handling and CI."],
] as const;

const projects = [
  {
    number: "01",
    name: "FlowPilot",
    line: "Automation that recovers.",
    description: "A full-stack workflow platform with a visual + JSON builder, live execution timeline, retries, cancellation, outbox, reruns and resume-from-failure.",
    accent: "from-violet-500/15 via-fuchsia-500/5 to-transparent",
    icon: Workflow,
    tags: ["Next.js", "TypeScript", "PostgreSQL", "Drizzle"],
    href: "/docs",
    link: "Explore product guide",
  },
  {
    number: "02",
    name: "MarketLens",
    line: "Sales, in focus.",
    description: "A CSV analytics product that validates data, aggregates revenue by date and product, and serves a real dashboard + JSON API. Standard library only.",
    accent: "from-emerald-500/15 via-lime-500/5 to-transparent",
    icon: Activity,
    tags: ["Python 3.11", "CSV", "WSGI API", "Unittest"],
    href: "/demo/marketlens/",
    link: "Open standalone demo",
  },
  {
    number: "03",
    name: "Northstar",
    line: "Know before users do.",
    description: "A configurable uptime monitor with bounded concurrent probes, response-time history, a local dashboard and a JSON status API.",
    accent: "from-sky-500/15 via-indigo-500/5 to-transparent",
    icon: ShieldCheck,
    tags: ["Python 3.11", "HTTP", "Concurrency", "Unittest"],
    href: "/demo/northstar/",
    link: "Open standalone demo",
  },
];

function SectionTitle({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return (
    <div className="mb-5 max-w-2xl">
      <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-primary uppercase">{eyebrow}</p>
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
    </div>
  );
}

export default function PortfolioPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 pb-12">
      <section className="relative overflow-hidden rounded-[28px] border bg-card px-6 py-10 shadow-sm sm:px-10 sm:py-14">
        <div className="pointer-events-none absolute -top-24 right-0 size-80 rounded-full bg-accent-gradient opacity-10 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.3fr_.7fr] lg:items-end">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border bg-background/75 px-3 py-1.5 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" /> Three independent products · one thoughtful engineering portfolio
            </div>
            <h1 className="max-w-3xl text-4xl leading-[1.02] font-semibold tracking-[-.055em] sm:text-6xl">Small systems.<br /><span className="bg-accent-gradient bg-clip-text text-transparent">Real work.</span></h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">Not concept cards or static mockups: each project has an executable core, a defined boundary, usable docs and tests that run without paid services.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a className={cn(buttonVariants(), "bg-accent-gradient text-white hover:opacity-90")} href="#projects"><Play className="fill-current" /> Explore the projects</a>
              <a className={buttonVariants({ variant: "outline" })} href="#film"><Play /> Watch the short film</a>
              <Link className={buttonVariants({ variant: "ghost" })} href="/portfolio/brief"><FileText /> Project brief</Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border bg-background/75 p-4"><p className="text-3xl font-semibold tracking-tight">03</p><p className="mt-1 text-xs text-muted-foreground">runnable products</p></div>
            <div className="rounded-2xl border bg-background/75 p-4"><p className="text-3xl font-semibold tracking-tight">0</p><p className="mt-1 text-xs text-muted-foreground">paid APIs required</p></div>
            <div className="col-span-2 rounded-2xl border bg-background/75 p-4"><div className="flex items-center gap-2 text-sm font-medium"><GitBranch className="size-4 text-primary" /> Quality gates are part of the product</div><p className="mt-1.5 text-xs leading-5 text-muted-foreground">Node and Python checks run in CI; demo data is included; secrets are not.</p></div>
          </div>
        </div>
      </section>

      <section id="film" className="scroll-mt-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-2 text-xs font-semibold tracking-[0.18em] text-primary uppercase">The short version</p><h2 className="text-2xl font-semibold tracking-tight">A 22-second product reel.</h2></div><a href="/media/portfolio-overview.mp4" download className="text-sm font-medium text-primary hover:underline">Download MP4</a></div>
        <Panel className="overflow-hidden p-2 sm:p-3"><video className="aspect-video w-full rounded-xl bg-[#0f141f]" controls preload="metadata" poster="/media/portfolio-poster.jpg" aria-label="Captioned overview of the three portfolio projects"><source src="/media/portfolio-overview.mp4" type="video/mp4" /><track kind="captions" src="/media/portfolio-overview.vtt" srcLang="en" label="English" default />Your browser does not support MP4 playback.</video><p className="px-2 pt-3 text-xs text-muted-foreground">Silent, captioned reel. Product dashboards are live demos below—not just scenes in this film.</p></Panel>
      </section>

      <section id="projects" className="scroll-mt-5">
        <SectionTitle eyebrow="The work" title="Three useful things, built end to end." copy="Each project addresses a distinct operational problem. The demos below are live services running from the same independent code you can install yourself." />
        <div className="space-y-5">
          {projects.map((project) => {
            const Icon = project.icon;
            const isPython = project.number !== "01";
            return (
              <article key={project.number} className="overflow-hidden rounded-[24px] border bg-card shadow-sm">
                <div className="grid lg:grid-cols-[.8fr_1.2fr]">
                  <div className={cn("relative flex min-h-[330px] flex-col justify-between bg-linear-to-br p-6 sm:p-8", project.accent)}>
                    <div className="flex items-start justify-between"><span className="font-mono text-sm text-muted-foreground">PROJECT / {project.number}</span><Icon className="size-5 text-primary" /></div>
                    <div><h3 className="text-3xl font-semibold tracking-tight">{project.name}</h3><p className="mt-1 text-lg text-primary">{project.line}</p><p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">{project.description}</p>
                      <div className="mt-5 flex flex-wrap gap-2">{project.tags.map((tag) => <span key={tag} className="rounded-full border bg-background/65 px-2.5 py-1 text-[11px] text-muted-foreground">{tag}</span>)}</div>
                      <a href={project.href} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-foreground hover:text-primary">{project.link}<ArrowUpRight className="size-4" /></a>
                    </div>
                    <p className="text-xs text-muted-foreground">{isPython ? "Standalone · Python standard library only" : "Full-stack · PostgreSQL-backed"}</p>
                  </div>
                  <div className="min-h-[330px] bg-background p-2 sm:p-3">
                    {isPython ? (
                      <iframe title={`${project.name} live product demo`} src={project.href} loading="lazy" className="h-[420px] w-full rounded-2xl border bg-white" />
                    ) : (
                      <div className="flex h-full min-h-[410px] flex-col justify-center rounded-2xl border bg-muted/20 p-6 sm:p-10">
                        <div className="flex size-12 items-center justify-center rounded-2xl bg-accent-gradient text-white"><Workflow className="size-6" /></div>
                        <p className="mt-5 text-xs font-semibold tracking-[.16em] text-primary uppercase">From trigger to recovery</p>
                        <h4 className="mt-2 max-w-lg text-2xl font-semibold tracking-tight">The interesting part is not the happy path.</h4>
                        <div className="mt-7 grid grid-cols-4 gap-2 text-center text-[11px]">
                          {["Trigger", "Validate", "Retry", "Recover"].map((step, index) => <div key={step} className="rounded-xl border bg-card p-3"><div className={cn("mx-auto mb-2 flex size-7 items-center justify-center rounded-full", index === 2 ? "bg-amber-500/10 text-amber-600" : "bg-primary/10 text-primary")}>{index === 2 ? <Timer className="size-3.5" /> : <Check className="size-3.5" />}</div>{step}</div>)}
                        </div>
                        <p className="mt-5 text-sm leading-6 text-muted-foreground">Persistent step attempts, visible errors, and a resume plan that reuses successful outputs instead of replaying everything.</p>
                        <Link href="/docs" className="mt-4 inline-flex w-fit items-center gap-2 text-sm font-semibold text-primary">Read the technical guide <ExternalLink className="size-3.5" /></Link>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <SectionTitle eyebrow="Quality, not claims" title="The checklist is backed by files and commands." copy="The detailed scope, proposal, install instructions and limitations are documented in the repository. Each row links a portfolio promise to something verifiable." />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {criteria.map(([title, description]) => <Panel key={title} className="min-h-36"><div className="flex items-center gap-2"><span className="flex size-6 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600"><Check className="size-3.5" /></span><h3 className="text-sm font-semibold">{title}</h3></div><p className="mt-2 text-xs leading-5 text-muted-foreground">{description}</p></Panel>)}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">FlowPilot workspace routes require administrator-provisioned sign-in and tenant-scoped data access; the Python services remain local, configured-target tools.</p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Panel><div className="flex items-center gap-2"><Timer className="size-4 text-primary" /><h2 className="font-semibold">Time-boxed scope</h2></div><ul className="mt-4 space-y-2 text-sm text-muted-foreground"><li className="flex justify-between gap-4"><span>FlowPilot workflow MVP</span><b className="text-foreground">8–10 days</b></li><li className="flex justify-between gap-4"><span>MarketLens analytics API</span><b className="text-foreground">3–4 days</b></li><li className="flex justify-between gap-4"><span>Northstar monitoring service</span><b className="text-foreground">3–4 days</b></li><li className="flex justify-between gap-4"><span>Docs, QA and delivery</span><b className="text-foreground">2–3 days</b></li></ul><Link href="/portfolio/scope" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary">Scope and acceptance criteria <ArrowDownRight className="size-4" /></Link></Panel>
        <Panel><div className="flex items-center gap-2"><Cpu className="size-4 text-primary" /><h2 className="font-semibold">A proposal with a point of view</h2></div><p className="mt-3 text-sm leading-6 text-muted-foreground">Automate lead intake from validation through enrichment to CRM notification, with a human-auditable run history and failure recovery. The proposal names what ships, what is deferred and where the production boundary sits.</p><Link href="/portfolio/proposal" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary">Read the tailored proposal <ArrowUpRight className="size-4" /></Link></Panel>
      </section>

      <section className="rounded-2xl border bg-muted/30 p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-semibold">Run the whole portfolio locally</h2><p className="mt-1 text-sm text-muted-foreground">Compose for FlowPilot, zero dependencies for both Python products. Commands and test instructions are in each project README.</p></div><Link href="/portfolio/guide" className={buttonVariants({ variant: "outline" })}><Database /> Install &amp; run guide</Link></div><div className="mt-4 flex flex-wrap gap-2 text-xs">{["docker compose up --build", "python3 -m sales_insights.app", "python3 -m uptime_sentinel.app"].map(command => <code key={command} className="rounded-lg border bg-card px-2.5 py-1.5">{command}</code>)}</div></section>
    </div>
  );
}
