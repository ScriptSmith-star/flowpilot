import type { WorkflowDefinition } from "@/lib/validation/workflow";

export interface SeedWorkflow {
  id: string;
  definition: WorkflowDefinition;
}

export const currencyReport: SeedWorkflow = {
  id: "wf_currency_report",
  definition: {
    name: "Daily Currency Report",
    description: "Fetches live exchange rates, extracts the currencies you care about, checks an optional alert threshold and sends a summary to the finance team.",
    icon: "banknote",
    inputs: [
      { name: "baseCurrency", label: "Base currency", type: "select", required: true, default: "USD", options: ["USD", "EUR", "GBP"] },
      { name: "targets", label: "Target currencies (comma separated)", type: "string", required: true, default: "EUR,GBP,JPY,IRR" },
      { name: "minRateAlert", label: "Alert when any rate is at least…", type: "number", required: false, description: "Optional. Leave empty to always send a plain report." },
    ],
    steps: [
      {
        id: "fetchRates",
        name: "Fetch exchange rates",
        type: "http_request",
        config: { method: "GET", url: "https://open.er-api.com/v6/latest/{{input.baseCurrency}}", expects: "json" },
        retry: { maxAttempts: 3, backoffMs: 500, backoff: "exponential" },
        timeoutMs: 10000,
        onError: "stop",
      },
      {
        id: "pickTargets",
        name: "Pick target currencies",
        type: "transform",
        config: {
          expression: String.raw`(
  $codes := $map($split(input.targets, ","), function($c) { $uppercase($trim($c)) })[$length($) > 0];
  $rates := steps.fetchRates.output.data.rates;
  $pairs := $codes.($lookup($rates, $) ? { $: $lookup($rates, $) });
  {
    "base": steps.fetchRates.output.data.base_code,
    "updatedAt": steps.fetchRates.output.data.time_last_update_utc,
    "rates": $count($pairs) > 0 ? $merge($pairs) : {},
    "missing": [$codes[$not($exists($lookup($rates, $)))]]
  }
)`,
        },
        onError: "stop",
      },
      {
        id: "checkThreshold",
        name: "Check alert threshold",
        type: "condition",
        config: {
          expression: String.raw`$not(input.minRateAlert) or $count($each(steps.pickTargets.output.rates, function($v) { $v >= input.minRateAlert ? $v })) > 0`,
          onFalse: "continue",
        },
        onError: "stop",
      },
      {
        id: "sendReport",
        name: "Send report to finance",
        type: "notify",
        config: {
          to: "finance-team@flowpilot.demo",
          subject: "Daily {{input.baseCurrency}} rates — {{ steps.pickTargets.output.updatedAt }}",
          body: String.raw`Base currency: {{input.baseCurrency}}

{{ $join($each(steps.pickTargets.output.rates, function($v, $k) { $k & ": " & $string($v) }), "\n") }}

{{ steps.checkThreshold.output.result and input.minRateAlert ? "ALERT: at least one rate reached " & input.minRateAlert : "No alert threshold reached." }}`,
        },
        onError: "stop",
      },
      {
        id: "logDone",
        name: "Log completion",
        type: "log",
        config: { message: "Report {{steps.sendReport.output.messageId}} sent for {{ $count($keys(steps.pickTargets.output.rates)) }} currencies" },
        onError: "continue",
      },
    ],
    output: {
      base: "{{ steps.pickTargets.output.base }}",
      updatedAt: "{{ steps.pickTargets.output.updatedAt }}",
      table: String.raw`{{ [$each(steps.pickTargets.output.rates, function($v, $k) { {"currency": $k, "rate": $v} })] }}`,
      missing: "{{ steps.pickTargets.output.missing }}",
      alertTriggered: "{{ steps.checkThreshold.output.result and $boolean(input.minRateAlert) }}",
      reportMessageId: "{{ steps.sendReport.output.messageId }}",
    },
  },
};

export const leadProcessing: SeedWorkflow = {
  id: "wf_lead_processing",
  definition: {
    name: "New Lead Processing",
    description: "Normalizes and scores an inbound lead, enriches the profile, creates a CRM record and notifies sales. Unqualified leads stop early.",
    icon: "user-plus",
    inputs: [
      { name: "fullName", label: "Full name", type: "string", required: true, default: "ada lovelace" },
      { name: "email", label: "Work email", type: "email", required: true, default: "ada@analytical-engines.io" },
      { name: "company", label: "Company", type: "string", required: false, default: "Analytical Engines Ltd" },
      { name: "budget", label: "Monthly budget (USD)", type: "number", required: false, default: 5000 },
    ],
    steps: [
      {
        id: "validateLead",
        name: "Normalize & score lead",
        type: "transform",
        config: {
          expression: String.raw`(
  $email := $lowercase($trim(input.email));
  $free := $contains($email, /@(gmail|yahoo|hotmail|outlook|aol)\./);
  $budget := input.budget ? $number(input.budget) : 0;
  $score := ($free ? 0 : 30) + (input.company ? 20 : 0) + ($budget >= 10000 ? 50 : ($budget >= 2000 ? 30 : ($budget > 0 ? 10 : 0)));
  {
    "fullName": $join($map($split($trim(input.fullName), " "), function($w) { $uppercase($substring($w, 0, 1)) & $lowercase($substring($w, 1)) }), " "),
    "email": $email,
    "company": input.company ? $trim(input.company) : "Independent",
    "budget": $budget,
    "emailType": $free ? "personal" : "business",
    "score": $score,
    "tier": $score >= 80 ? "hot" : ($score >= 50 ? "warm" : "cold")
  }
)`,
        },
        onError: "stop",
      },
      {
        id: "isQualified",
        name: "Is the lead qualified? (score ≥ 50)",
        type: "condition",
        config: { expression: "steps.validateLead.output.score >= 50", onFalse: "skip_remaining" },
        onError: "stop",
      },
      {
        id: "enrichProfile",
        name: "Enrich profile (randomuser.me)",
        type: "http_request",
        config: { method: "GET", url: "https://randomuser.me/api/?inc=name,location,picture&noinfo", expects: "json" },
        retry: { maxAttempts: 2, backoffMs: 400, backoff: "fixed" },
        timeoutMs: 8000,
        onError: "fallback",
        fallbackOutput: {
          status: 0,
          headers: {},
          data: { results: [{ name: { first: "Unknown", last: "Contact" }, location: { city: "Unknown", country: "Unknown" } }] },
        },
      },
      {
        id: "createCrmRecord",
        name: "Create CRM record",
        type: "http_request",
        config: {
          method: "POST",
          url: "internal:/api/demo/echo",
          headers: { "content-type": "application/json" },
          body: {
            source: "flowpilot",
            runId: "{{ run.id }}",
            lead: "{{ steps.validateLead.output }}",
            profile: "{{ $exists(steps.enrichProfile.output.data.results) ? steps.enrichProfile.output.data.results[0] : null }}",
          },
          expects: "json",
        },
        onError: "stop",
      },
      {
        id: "notifySales",
        name: "Notify sales team",
        type: "notify",
        config: {
          to: "sales@flowpilot.demo",
          subject: "New {{steps.validateLead.output.tier}} lead: {{steps.validateLead.output.fullName}} ({{steps.validateLead.output.score}}/100)",
          body: "Company: {{steps.validateLead.output.company}}\nEmail: {{steps.validateLead.output.email}} ({{steps.validateLead.output.emailType}})\nBudget: ${{steps.validateLead.output.budget}}/month\nLocation: {{ steps.enrichProfile.output.data.results[0].location.city }}, {{ steps.enrichProfile.output.data.results[0].location.country }}",
        },
        onError: "continue",
      },
      {
        id: "welcomeEmail",
        name: "Send welcome email to lead",
        type: "notify",
        config: {
          to: "{{steps.validateLead.output.email}}",
          subject: "Welcome aboard, {{ $split(steps.validateLead.output.fullName, \" \")[0] }}!",
          body: "Hi {{steps.validateLead.output.fullName}},\n\nThanks for your interest. A member of our team will reach out within one business day.\n\n— The FlowPilot team",
        },
        onError: "continue",
      },
    ],
    output: {
      qualified: "{{ steps.isQualified.output.result }}",
      score: "{{ steps.validateLead.output.score }}",
      lead: "{{ steps.validateLead.output }}",
      crmRecordCreated: "{{ steps.createCrmRecord.status = 'success' }}",
      profileSource: "{{ steps.enrichProfile.status = 'success' ? 'randomuser.me' : (steps.enrichProfile.status = 'failed' ? 'fallback profile' : 'not executed') }}",
    },
  },
};

export const resilientDemo: SeedWorkflow = {
  id: "wf_resilient_demo",
  definition: {
    name: "Resilient API Demo",
    description: "Shows retries, backoff, timeouts and error policies on purpose using built-in demo endpoints — no internet required.",
    icon: "shield-check",
    inputs: [
      {
        name: "scenario",
        label: "Scenario",
        type: "select",
        required: true,
        default: "recovers-after-retries",
        options: ["recovers-after-retries", "fails-hard", "continue-on-error"],
        description: "recovers-after-retries: flaky call heals · fails-hard: critical call fails, run stops · continue-on-error: optional call fails, run is partial",
      },
    ],
    steps: [
      { id: "warmup", name: "Warm up", type: "delay", config: { ms: 500 }, onError: "stop" },
      {
        id: "unstableCall",
        name: "Call flaky service (fails twice)",
        type: "http_request",
        config: { method: "GET", url: "internal:/api/demo/flaky?key={{run.id}}&failTimes=2", expects: "json" },
        retry: { maxAttempts: 4, backoffMs: 600, backoff: "exponential" },
        timeoutMs: 5000,
        onError: "stop",
      },
      {
        id: "optionalCall",
        name: "Optional enrichment call",
        type: "http_request",
        config: { method: "GET", url: "internal:/api/demo/{{ input.scenario = 'continue-on-error' ? 'always-fail' : 'slow?ms=100' }}", expects: "json" },
        onError: "continue",
      },
      {
        id: "criticalCall",
        name: "Critical call",
        type: "http_request",
        config: { method: "GET", url: "internal:/api/demo/{{ input.scenario = 'fails-hard' ? 'always-fail' : 'slow?ms=100' }}", expects: "json" },
        onError: "stop",
      },
      {
        id: "finalNotify",
        name: "Send completion notice",
        type: "notify",
        config: {
          to: "ops@flowpilot.demo",
          subject: "Resilient API Demo finished ({{input.scenario}})",
          body: "The flaky service answered on attempt {{steps.unstableCall.output.data.attempt}}.\nOptional call status: {{steps.optionalCall.status}}\nCritical call status: {{steps.criticalCall.status}}",
        },
        onError: "stop",
      },
    ],
    output: {
      scenario: "{{ input.scenario }}",
      flakyServiceAnsweredOnAttempt: "{{ $exists(steps.unstableCall.output) ? steps.unstableCall.output.data.attempt : null }}",
      optionalCall: "{{ steps.optionalCall.status }}",
      criticalCall: "{{ steps.criticalCall.status }}",
      messageId: "{{ steps.finalNotify.output.messageId }}",
    },
  },
};

export const SEED_WORKFLOWS: SeedWorkflow[] = [currencyReport, leadProcessing, resilientDemo];
