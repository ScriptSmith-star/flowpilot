/** Finds the character range of a JSON path inside raw JSON text (used for inline error hints). */
export function locateJsonPath(text: string, path: (string | number)[]): { from: number; to: number } {
  for (let len = path.length; len >= 0; len--) {
    const r = tryLocate(text, path.slice(0, len));
    if (r) return r;
  }
  return { from: 0, to: Math.min(1, text.length) };
}

function tryLocate(text: string, path: (string | number)[]): { from: number; to: number } | null {
  let i = 0;
  const ws = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  const skipString = (): string => {
    const s = i;
    i++;
    while (i < text.length && text[i] !== '"') {
      if (text[i] === "\\") i++;
      i++;
    }
    i++;
    return text.slice(s, i);
  };
  const skipValue = (): void => {
    ws();
    const c = text[i];
    if (c === '"') {
      skipString();
    } else if (c === "{" || c === "[") {
      const close = c === "{" ? "}" : "]";
      i++;
      ws();
      if (text[i] === close) {
        i++;
        return;
      }
      for (;;) {
        ws();
        if (c === "{") {
          skipString();
          ws();
          i++;
        }
        skipValue();
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        i++;
        break;
      }
    } else {
      while (i < text.length && !/[,}\]\s]/.test(text[i])) i++;
    }
  };
  const find = (p: number): { from: number; to: number } | null => {
    ws();
    const start = i;
    if (p === path.length) {
      skipValue();
      return { from: start, to: i };
    }
    const seg = path[p];
    const c = text[i];
    if (c === "{") {
      i++;
      for (;;) {
        ws();
        if (text[i] === "}") return null;
        const keyStart = i;
        const key = JSON.parse(skipString()) as string;
        ws();
        i++;
        if (key === seg) {
          const inner = find(p + 1);
          return inner ?? { from: keyStart, to: keyStart + key.length + 2 };
        }
        skipValue();
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        return null;
      }
    }
    if (c === "[") {
      i++;
      let idx = 0;
      for (;;) {
        ws();
        if (text[i] === "]") return null;
        if (idx === seg) return find(p + 1);
        skipValue();
        idx++;
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        return null;
      }
    }
    return null;
  };
  try {
    return find(0);
  } catch {
    return null;
  }
}

export function lineOf(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}
