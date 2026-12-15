import type { WorkflowDefinition } from "@/lib/validation/workflow";

export interface Example {
  title: string;
  description: string;
  definition: WorkflowDefinition;
}

/** Every example uses only built-in demo endpoints, so it runs offline. */
export const EXAMPLES: Record<string, Example> = {
  "http-fetch": {
    title: "HTTP request",
    description: "POSTs JSON to the built-in echo endpoint and reads the response.",
    definition: {
      name: "Docs · HTTP request",
      description: "Calls the built-in echo endpoint with a templated JSON body.",
      icon: "globe",
      inputs: [{ name: "name", label: "Your name", type: "string", required: true, default: "Ada" }],
      steps: [
        {
          id: "callEcho",
          name: "Call echo endpoint",
          type: "http_request",
          config: { method: "POST", url: "internal:/api/demo/echo", headers: { "content-type": "application/json" }, body: { greeting: "Hello {{input.name}}!" }, expects: "json" },
          onError: "stop",
        },
      ],
      output: { greeting: "{{ steps.callEcho.output.data.greeting }}", httpStatus: "{{ steps.callEcho.output.status }}" },
    },
  },
  transform: {
    title: "Transform",
    description: "Computes tax and total with a JSONata expression.",
    definition: {
      name: "Docs · Transform",
      description: "Uses JSONata to compute an invoice total.",
      icon: "file-text",
      inputs: [
        { name: "amount", label: "Net amount", type: "number", required: true, default: 250 },
        { name: "taxRate", label: "Tax rate (%)", type: "number", required: true, default: 20 },
      ],
      steps: [
        {
          id: "calc",
          name: "Calculate invoice",
          type: "transform",
          config: { expression: '{ "net": input.amount, "tax": input.amount * input.taxRate / 100, "total": input.amount * (1 + input.taxRate / 100) }' },
          onError: "stop",
        },
      ],
      output: { total: "{{ steps.calc.output.total }}", invoice: "{{ steps.calc.output }}" },
    },
  },
  condition: {
    title: "Condition",
    description: "Stops early (as a success) when the score is too low.",
    definition: {
      name: "Docs · Condition",
      description: "Skips the remaining steps when the score is below the threshold.",
      icon: "zap",
      inputs: [{ name: "score", label: "Score (0-100)", type: "number", required: true, default: 82 }],
      steps: [
        { id: "gate", name: "Score ≥ 70?", type: "condition", config: { expression: "input.score >= 70", onFalse: "skip_remaining" }, onError: "stop" },
        { id: "approve", name: "Log approval", type: "log", config: { message: "Approved with score {{input.score}}" }, onError: "stop" },
      ],
      output: { approved: "{{ steps.gate.output.result }}" },
    },
  },
  notify: {
    title: "Notify",
    description: "Writes a templated message to the simulated Outbox.",
    definition: {
      name: "Docs · Notify",
      description: "Sends a (simulated) email to the Outbox.",
      icon: "mail",
      inputs: [
        { name: "to", label: "Recipient", type: "email", required: true, default: "team@example.com" },
        { name: "topic", label: "Topic", type: "string", required: true, default: "Weekly sync" },
      ],
      steps: [{ id: "mail", name: "Send message", type: "notify", config: { to: "{{input.to}}", subject: "Reminder: {{input.topic}}", body: "Hi!\n\nThis is a reminder about “{{input.topic}}”.\nRun id: {{run.id}}" }, onError: "stop" }],
      output: { messageId: "{{ steps.mail.output.messageId }}" },
    },
  },
  "retry-fallback": {
    title: "Retry & fallback",
    description: "A call that keeps failing, retried twice, then replaced by a fallback value.",
    definition: {
      name: "Docs · Retry & fallback",
      description: "Demonstrates retry with backoff and onError=fallback (run ends as partial).",
      icon: "shield-check",
      inputs: [],
      steps: [
        {
          id: "unreliable",
          name: "Unreliable lookup",
          type: "http_request",
          config: { method: "GET", url: "internal:/api/demo/flaky?key={{run.id}}&failTimes=5", expects: "json" },
          retry: { maxAttempts: 2, backoffMs: 300, backoff: "exponential" },
          timeoutMs: 5000,
          onError: "fallback",
          fallbackOutput: { status: 0, data: { source: "fallback", message: "Service unavailable — using cached value" } },
        },
      ],
      output: { source: "{{ steps.unreliable.output.data.source }}", message: "{{ steps.unreliable.output.data.message }}" },
    },
  },
  complete: {
    title: "Support ticket triage",
    description: "Classifies a ticket, survives a flaky SLA lookup, creates a ticket and notifies both sides.",
    definition: {
      name: "Support Ticket Triage",
      description: "Classifies an inbound support request, looks up the SLA (with retries), creates a ticket and notifies support and the customer.",
      icon: "bot",
      inputs: [
        { name: "customerName", label: "Customer name", type: "string", required: true, default: "Priya Raman" },
        { name: "email", label: "Customer email", type: "email", required: true, default: "priya@example.com" },
        { name: "subject", label: "Subject", type: "string", required: true, default: "Checkout page keeps timing out" },
        { name: "message", label: "Message", type: "string", required: true, default: "Urgent: our payment page has been down for all users since 9am." },
        { name: "plan", label: "Plan", type: "select", required: true, default: "pro", options: ["free", "pro", "enterprise"] },
      ],
      steps: [
        {
          id: "classify",
          name: "Classify the request",
          type: "transform",
          config: {
            expression:
              '(\n  $text := $lowercase(input.subject & " " & input.message);\n  $urgent := $contains($text, /urgent|down|outage|asap|blocked/);\n  {\n    "customer": input.customerName,\n    "urgent": $urgent,\n    "priority": $urgent ? (input.plan = "enterprise" ? "P1" : "P2") : "P3",\n    "excerpt": $substring(input.message, 0, 60)\n  }\n)',
          },
          onError: "stop",
        },
        {
          id: "checkSla",
          name: "Look up SLA policy (flaky service)",
          type: "http_request",
          config: { method: "GET", url: "internal:/api/demo/flaky?key={{run.id}}&failTimes=1", expects: "json" },
          retry: { maxAttempts: 3, backoffMs: 300, backoff: "exponential" },
          timeoutMs: 5000,
          onError: "stop",
        },
        { id: "isUrgent", name: "Urgent?", type: "condition", config: { expression: "steps.classify.output.urgent", onFalse: "continue" }, onError: "stop" },
        {
          id: "createTicket",
          name: "Create ticket",
          type: "http_request",
          config: {
            method: "POST",
            url: "internal:/api/demo/echo",
            headers: { "content-type": "application/json" },
            body: { ref: "TCK-{{ $uppercase($substring(run.id, 4, 6)) }}", customer: "{{ input.email }}", priority: "{{ steps.classify.output.priority }}", sla: "{{ steps.checkSla.output.data.message }}" },
            expects: "json",
          },
          onError: "stop",
        },
        {
          id: "notifySupport",
          name: "Notify support team",
          type: "notify",
          config: { to: "support@acme.example", subject: "[{{steps.classify.output.priority}}] {{input.subject}}", body: "From: {{input.customerName}} <{{input.email}}>\nPlan: {{input.plan}}\nTicket: {{steps.createTicket.output.data.ref}}\n\n{{input.message}}" },
          onError: "continue",
        },
        {
          id: "confirmCustomer",
          name: "Confirm to customer",
          type: "notify",
          config: { to: "{{input.email}}", subject: "We got your request ({{steps.createTicket.output.data.ref}})", body: "Hi {{input.customerName}},\n\nYour request was classified as {{steps.classify.output.priority}}. We will get back to you shortly." },
          onError: "continue",
        },
        { id: "logDone", name: "Log result", type: "log", config: { message: "Ticket {{steps.createTicket.output.data.ref}} created ({{steps.classify.output.priority}})" }, onError: "continue" },
      ],
      output: {
        ticketRef: "{{ steps.createTicket.output.data.ref }}",
        priority: "{{ steps.classify.output.priority }}",
        urgent: "{{ steps.classify.output.urgent }}",
        slaLookupAttempt: "{{ steps.checkSla.output.data.attempt }}",
      },
    },
  },
};
