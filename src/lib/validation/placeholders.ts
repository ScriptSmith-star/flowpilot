/**
 * Pure (browser + server) scanner for `{{ ... }}` placeholders.
 * Handles nested braces and quoted strings so JSONata object constructors
 * such as {{ {"a": {"b": 1}} }} are parsed correctly.
 */
export type Segment = { type: "text"; value: string } | { type: "expr"; value: string };

export function parseTemplate(input: string): Segment[] {
  const segments: Segment[] = [];
  let text = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] === "{" && input[i + 1] === "{") {
      let depth = 0;
      let quote: string | null = null;
      let end = -1;
      for (let j = i + 2; j < input.length; j++) {
        const c = input[j];
        if (quote) {
          if (c === "\\") j++;
          else if (c === quote) quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") {
          quote = c;
          continue;
        }
        if (c === "{") depth++;
        else if (c === "}") {
          if (depth === 0 && input[j + 1] === "}") {
            end = j;
            break;
          }
          if (depth > 0) depth--;
        }
      }
      if (end < 0) throw new Error(`Unterminated "{{" placeholder at position ${i}`);
      const expr = input.slice(i + 2, end).trim();
      if (!expr) throw new Error(`Empty "{{ }}" placeholder at position ${i}`);
      if (text) {
        segments.push({ type: "text", value: text });
        text = "";
      }
      segments.push({ type: "expr", value: expr });
      i = end + 2;
      continue;
    }
    text += input[i];
    i++;
  }
  if (text) segments.push({ type: "text", value: text });
  return segments;
}

export function hasPlaceholders(input: string): boolean {
  return input.includes("{{");
}
