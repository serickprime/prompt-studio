import { describe, it } from "node:test";
import assert from "node:assert/strict";

// ── Variable extraction and substitution ──────────────────────

const VARIABLE_REGEX = /\{\{(\w+)\}\}/g;

function extractVariables(text: string): string[] {
  const vars: string[] = [];
  let match;
  while ((match = VARIABLE_REGEX.exec(text)) !== null) {
    if (!vars.includes(match[1])) {
      vars.push(match[1]);
    }
  }
  return vars;
}

function substituteVariables(
  text: string,
  values: Record<string, string>
): string {
  return text.replace(VARIABLE_REGEX, (_, name) => {
    return values[name] ?? `{{${name}}}`;
  });
}

describe("extractVariables", () => {
  it("extracts single variable", () => {
    assert.deepEqual(extractVariables("Hello {{name}}"), ["name"]);
  });

  it("extracts multiple variables", () => {
    assert.deepEqual(
      extractVariables("{{greet}} {{name}}, you are {{age}}"),
      ["greet", "name", "age"]
    );
  });

  it("deduplicates variables", () => {
    assert.deepEqual(
      extractVariables("{{name}} is {{name}}"),
      ["name"]
    );
  });

  it("returns empty array for no variables", () => {
    assert.deepEqual(extractVariables("Hello world"), []);
  });

  it("handles empty string", () => {
    assert.deepEqual(extractVariables(""), []);
  });

  it("ignores malformed placeholders", () => {
    assert.deepEqual(extractVariables("{name} {{name} {name}}"), []);
  });
});

describe("substituteVariables", () => {
  it("substitutes variables with values", () => {
    assert.equal(
      substituteVariables("Hello {{name}}", { name: "World" }),
      "Hello World"
    );
  });

  it("leaves unresolved variables as-is", () => {
    assert.equal(
      substituteVariables("Hello {{name}}", {}),
      "Hello {{name}}"
    );
  });

  it("substitutes multiple variables", () => {
    assert.equal(
      substituteVariables("{{a}} and {{b}}", { a: "X", b: "Y" }),
      "X and Y"
    );
  });

  it("handles empty text", () => {
    assert.equal(substituteVariables("", { a: "X" }), "");
  });
});

// ── Version equality comparison ──────────────────────────────

function versionsAreEqual(
  a: {
    system_prompt: string | null;
    user_prompt: string;
    variables: unknown;
    selected_models: unknown;
    model_mode: string;
    temperature: number;
    max_tokens: number;
  },
  b: {
    system_prompt: string | null;
    user_prompt: string;
    variables: unknown;
    selected_models: unknown;
    model_mode: string;
    temperature: number;
    max_tokens: number;
  }
): boolean {
  return (
    (a.system_prompt ?? "") === (b.system_prompt ?? "") &&
    a.user_prompt === b.user_prompt &&
    JSON.stringify(a.variables) === JSON.stringify(b.variables) &&
    JSON.stringify(a.selected_models) === JSON.stringify(b.selected_models) &&
    a.model_mode === b.model_mode &&
    a.temperature === b.temperature &&
    a.max_tokens === b.max_tokens
  );
}

const base = {
  system_prompt: "You are helpful",
  user_prompt: "Hello",
  variables: [{ name: "x", default: "" }],
  selected_models: ["openai/gpt-4"],
  model_mode: "manual",
  temperature: 0.7,
  max_tokens: 4096,
};

describe("versionsAreEqual", () => {
  it("returns true for identical versions", () => {
    assert.ok(versionsAreEqual(base, base));
  });

  it("returns false when system_prompt differs", () => {
    assert.ok(!versionsAreEqual(base, { ...base, system_prompt: "Changed" }));
  });

  it("returns false when user_prompt differs", () => {
    assert.ok(!versionsAreEqual(base, { ...base, user_prompt: "Different" }));
  });

  it("returns false when temperature differs", () => {
    assert.ok(!versionsAreEqual(base, { ...base, temperature: 1.0 }));
  });

  it("treats null and empty string system_prompt as equal", () => {
    assert.ok(
      versionsAreEqual(
        { ...base, system_prompt: null },
        { ...base, system_prompt: "" }
      )
    );
  });

  it("returns false when selected_models differ", () => {
    assert.ok(
      !versionsAreEqual(base, {
        ...base,
        selected_models: ["anthropic/claude-3"],
      })
    );
  });
});

// ── Free model detection ─────────────────────────────────────

function isFree(model: {
  id: string;
  pricing: { prompt: string; completion: string };
}): boolean {
  return (
    model.id.endsWith(":free") ||
    (Number(model.pricing.prompt) === 0 && Number(model.pricing.completion) === 0)
  );
}

describe("isFree model detection", () => {
  it("detects :free suffix", () => {
    assert.ok(
      isFree({
        id: "openai/gpt-4o-mini:free",
        pricing: { prompt: "0", completion: "0" },
      })
    );
  });

  it("detects zero pricing", () => {
    assert.ok(
      isFree({
        id: "meta-llama/llama-3-8b",
        pricing: { prompt: "0", completion: "0" },
      })
    );
  });

  it("rejects paid model", () => {
    assert.ok(
      !isFree({
        id: "openai/gpt-4",
        pricing: { prompt: "0.01", completion: "0.03" },
      })
    );
  });

  it("rejects model with only prompt free", () => {
    assert.ok(
      !isFree({
        id: "some/model",
        pricing: { prompt: "0", completion: "0.01" },
      })
    );
  });
});

// ── Run status determination ─────────────────────────────────

type ResponseStatus = "streaming" | "completed" | "error";

function determineRunStatus(
  statuses: ResponseStatus[]
): "running" | "completed" | "partial" | "failed" {
  if (statuses.length === 0) return "failed";

  const allCompleted = statuses.every((s) => s === "completed");
  const allFailed = statuses.every((s) => s === "error");
  const anyStreaming = statuses.some((s) => s === "streaming");

  if (anyStreaming) return "running";
  if (allFailed) return "failed";
  if (allCompleted) return "completed";
  return "partial";
}

describe("determineRunStatus", () => {
  it("returns completed when all completed", () => {
    assert.equal(
      determineRunStatus(["completed", "completed"]),
      "completed"
    );
  });

  it("returns failed when all failed", () => {
    assert.equal(
      determineRunStatus(["error", "error"]),
      "failed"
    );
  });

  it("returns partial when some completed and some failed", () => {
    assert.equal(
      determineRunStatus(["completed", "error"]),
      "partial"
    );
  });

  it("returns running when any streaming", () => {
    assert.equal(
      determineRunStatus(["streaming", "completed"]),
      "running"
    );
  });

  it("returns failed for empty array", () => {
    assert.equal(determineRunStatus([]), "failed");
  });

  it("returns running when single streaming", () => {
    assert.equal(determineRunStatus(["streaming"]), "running");
  });
});

// ── Bytea encoding/decoding (pure logic) ─────────────────────

function encodeBytea(buffer: Buffer): string {
  return "\\x" + buffer.toString("hex");
}

function decodeBytea(
  value: Buffer | Uint8Array | string | number[] | { type: "Buffer"; data: number[] }
): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value)) return Buffer.from(value);
  if (typeof value === "object" && value !== null && "type" in value && (value as { type: string }).type === "Buffer") {
    return Buffer.from((value as { data: number[] }).data);
  }
  if (typeof value === "string") {
    if (value.startsWith("\\x")) {
      return Buffer.from(value.slice(2), "hex");
    }
    return Buffer.from(value, "hex");
  }
  throw new Error("Unsupported bytea value format");
}

describe("encodeBytea / decodeBytea", () => {
  it("round-trips buffer through encode/decode", () => {
    const original = Buffer.from("hello world");
    const encoded = encodeBytea(original);
    assert.equal(encoded, "\\x68656c6c6f20776f726c64");
    const decoded = decodeBytea(encoded);
    assert.ok(Buffer.isBuffer(decoded));
    assert.equal(decoded.toString("utf8"), "hello world");
  });

  it("decodes from plain hex string", () => {
    const decoded = decodeBytea("68656c6c6f");
    assert.equal(decoded.toString("utf8"), "hello");
  });

  it("decodes from Uint8Array", () => {
    const arr = new Uint8Array([72, 101, 108]);
    const decoded = decodeBytea(arr);
    assert.equal(decoded.toString("utf8"), "Hel");
  });

  it("decodes from number array", () => {
    const decoded = decodeBytea([72, 105]);
    assert.equal(decoded.toString("utf8"), "Hi");
  });

  it("decodes from Buffer object format", () => {
    const buf = Buffer.from("test");
    const jsonBuf = { type: "Buffer", data: Array.from(buf) };
    const decoded = decodeBytea(jsonBuf as unknown as { type: "Buffer"; data: number[] });
    assert.equal(decoded.toString("utf8"), "test");
  });

  it("returns buffer directly if already buffer", () => {
    const buf = Buffer.from("abc");
    assert.equal(decodeBytea(buf), buf);
  });
});
