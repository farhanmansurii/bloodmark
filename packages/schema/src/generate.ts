import { writeFileSync } from "node:fs";
import { toJSONSchema } from "./json-schema.js";

const file = new URL("../../../schema/document-v1.schema.json", import.meta.url);
writeFileSync(file, `${JSON.stringify(toJSONSchema(), null, 2)}\n`);
