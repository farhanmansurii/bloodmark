/** Codes that a phone or a till reads. The engine makes them, so a template prints the same ones. */

import type { Block } from "../blocks.ts";

export const CODES: Block[] = [
  { id: "qr", name: "QR code", words: "link website scan phone square address", group: "blocks", size: { w: 96, h: 96 }, keepRatio: true, data: { text: "https://example.org" }, picture: { w: 84, h: 84 }, make: ({ text }, { w, look }) => ({ type: "qr", x: 0, y: 0, w, text, color: look.ink }) },
  { id: "barcode", name: "Bar code", words: "product number scan lines ean label", group: "blocks", size: { w: 160, h: 56 }, data: { text: "BM-1024" }, picture: { w: 110, h: 44 }, make: ({ text }, { w, h, look }) => ({ type: "barcode", x: 0, y: 0, w, h, text, label: true, color: look.ink }) },
];
