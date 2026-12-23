import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toJSONSchema } from "./json-schema.js";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../../../schema/document-v1.schema.json");
const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://example.local/document-v1.schema.json",
  title: "A4 document format v1",
  ...toJSONSchema(),
};
writeFileSync(out, `${JSON.stringify(schema, null, 2)}\n`);
