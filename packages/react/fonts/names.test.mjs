import assert from "node:assert/strict";
import { test } from "node:test";
import { GOOGLE } from "./google.ts";
import { fileOf, findFamilies, fontName, readList, readName } from "./names.ts";

const list = readList(GOOGLE);
const names = (typed, kind = "") => findFamilies(list, typed, kind).map(({ name }) => name);

test("a font name says its family and its weight, and the other way round", () => {
  for (const [name, family, weight] of [["Inter", "Inter", 400], ["Inter Semi Bold", "Inter", 600], ["Inter Extra Light", "Inter", 200], ["Archivo Black", "Archivo", 900]]) {
    assert.deepEqual(readName(name), { family, weight });
    assert.equal(fontName(family, weight), name);
  }
  assert.equal(fileOf("IBM Plex Sans", 600), "https://cdn.jsdelivr.net/npm/@expo-google-fonts/ibm-plex-sans/600SemiBold/IBMPlexSans_600SemiBold.ttf");
});
test("the search finds a name, a script and a kind", () => {
  assert.equal(names("inter")[0], "Inter");
  assert.ok(names("hindi").includes("Hind"));
  assert.ok(names("", "m").includes("JetBrains Mono") && !names("", "m").includes("Inter"));
  assert.deepEqual(names("zzzz"), []);
});
