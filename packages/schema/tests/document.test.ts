import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineTemplate, parseDocument, toJSONSchema } from "../src/index.js";

const root = resolve(import.meta.dirname, "../../..");

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("document format v1", () => {
  it("accepts every shipped example document", () => {
    const dir = resolve(root, "examples");
    const files = readdirSync(dir).filter((name) => name.endsWith(".json") && !name.endsWith(".data.json"));
    expect(files.length).toBeGreaterThan(4);
    for (const file of files) {
      const result = parseDocument(readJson(resolve(dir, file)));
      expect(result, file).toMatchObject({ ok: true });
    }
  });

  it("rejects an unknown key and names its path", () => {
    const result = parseDocument({
      version: 1,
      pages: [{ elements: [{ type: "rect", x: 0, y: 0, w: 10, h: 10, glow: true }] }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.path.includes("pages[0].elements[0]"))).toBe(true);
  });

  it("accepts a table with computed columns and a footer chain", () => {
    const result = parseDocument(readJson(resolve(root, "examples/table.json")));
    expect(result.ok).toBe(true);
  });

  it("keeps the generated JSON Schema identical to the Zod source", () => {
    const generated = readJson(resolve(root, "schema/document-v1.schema.json")) as Record<string, unknown>;
    const live = toJSONSchema();
    expect(generated.type).toBe(live.type);
    expect(generated.properties).toEqual(live.properties);
  });

  it("accepts a template expression where a number is required", () => {
    const result = parseDocument({
      version: 1,
      pages: [{ elements: [{ type: "text", x: 10, y: "{{line.y}}", text: "{{line.label}}" }] }],
    });
    expect(result.ok).toBe(true);
  });

  it("rejects an unknown document key", () => {
    const result = parseDocument({ version: 1, pages: [{ elements: [] }], extra: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.path === "(root)" || error.message.length > 0)).toBe(true);
  });

  it("defines a template against the document schema", () => {
    const template = defineTemplate({
      input: z.object({ customer: z.string() }),
      document: readJson(resolve(root, "examples/table.json")),
    });
    expect(template.parse({ customer: "Ada" })).toEqual({ customer: "Ada" });
    expect(template.toJSONSchema().type).toBe("object");
  });
});
