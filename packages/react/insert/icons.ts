/** Line icons for pages. Every one is a single path on a grid of 24 with a line of 1.6 and round ends, so all of them look like one hand. */

import { applyCommand, ownBox, type Element } from "@bloodmark/editor";
import type { Block } from "../blocks.ts";

const round = (x: number, y: number, r: number) => `M${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}Z`;
const DISC = round(12, 12, 9);
/** A dot is a line that goes nowhere: its round ends draw it. */
const dot = (x: number, y: number) => `M${x} ${y}V${y + 0.01}`;

type Drawing = [id: string, name: string, words: string, d: string];
const DRAWINGS: Drawing[] = [
  ["phone", "Phone", "call telephone contact number", "M8.3 3.5H5.3A1.8 1.8 0 0 0 3.5 5.4A16.9 16.9 0 0 0 18.6 20.5A1.8 1.8 0 0 0 20.5 18.7V15.7A1.6 1.6 0 0 0 19.3 14.15L16.3 13.4A1.6 1.6 0 0 0 14.75 13.8L13.6 15A13 13 0 0 1 9 10.4L10.2 9.25A1.6 1.6 0 0 0 10.6 7.7L9.85 4.7A1.6 1.6 0 0 0 8.3 3.5Z"],
  ["mobile", "Mobile phone", "smartphone device screen", "M8.5 2.75H15.5A2 2 0 0 1 17.5 4.75V19.25A2 2 0 0 1 15.5 21.25H8.5A2 2 0 0 1 6.5 19.25V4.75A2 2 0 0 1 8.5 2.75ZM11 18.25H13"],
  ["mail", "Mail", "email letter envelope contact post", "M5 5H19A2.25 2.25 0 0 1 21.25 7.25V16.75A2.25 2.25 0 0 1 19 19H5A2.25 2.25 0 0 1 2.75 16.75V7.25A2.25 2.25 0 0 1 5 5ZM3.4 5.9L10.5 12A2.3 2.3 0 0 0 13.5 12L20.6 5.9"],
  ["chat", "Message", "chat talk comment speech bubble", "M5.25 4H18.75A2.25 2.25 0 0 1 21 6.25V14.75A2.25 2.25 0 0 1 18.75 17H11.5L7 20.75V17H5.25A2.25 2.25 0 0 1 3 14.75V6.25A2.25 2.25 0 0 1 5.25 4ZM7.75 8.75H16.25M7.75 12.25H13"],
  ["send", "Send", "paper plane message", "M21 3L10.5 13.5M21 3L14.5 21L10.5 13.5L3 9.5Z"],
  ["globe", "Website", "globe world internet web earth language", `${DISC}M3 12H21M12 3C14.6 5.5 15.9 8.6 15.9 12C15.9 15.4 14.6 18.5 12 21C9.4 18.5 8.1 15.4 8.1 12C8.1 8.6 9.4 5.5 12 3Z`],
  ["place", "Place", "pin location address marker where", `M19 10C19 15 12 21.25 12 21.25C12 21.25 5 15 5 10A7 7 0 0 1 19 10Z${round(12, 9.9, 2.6)}`],
  ["map", "Map", "route plan way travel", "M3 6.2L9 3.8L15 6.2L21 3.8V17.8L15 20.2L9 17.8L3 20.2ZM9 3.8V17.8M15 6.2V20.2"],
  ["calendar", "Calendar", "date day month appointment", "M5.5 4.75H18.5A2.25 2.25 0 0 1 20.75 7V18.5A2.25 2.25 0 0 1 18.5 20.75H5.5A2.25 2.25 0 0 1 3.25 18.5V7A2.25 2.25 0 0 1 5.5 4.75ZM3.25 9.75H20.75M8 2.75V6.5M16 2.75V6.5"],
  ["clock", "Clock", "time hour hours open", `${DISC}M12 6.75V12L15.5 14`],
  ["bell", "Bell", "alarm notice ring reminder", "M12 3.25A5.75 5.75 0 0 0 6.25 9V13.2L4.55 16.35A.8 .8 0 0 0 5.25 17.5H18.75A.8 .8 0 0 0 19.45 16.35L17.75 13.2V9A5.75 5.75 0 0 0 12 3.25ZM9.75 20.5A2.6 2.6 0 0 0 14.25 20.5"],

  ["tick", "Tick", "check done yes ok right", "M4.75 12.75L9.75 17.75L19.5 7"],
  ["tick-circle", "Tick in a circle", "check done yes ok", `${DISC}M8 12.4L10.9 15.25L16 9.5`],
  ["cross", "Cross", "no wrong close x", "M6 6L18 18M18 6L6 18"],
  ["cross-circle", "Cross in a circle", "no wrong close x", `${DISC}M9 9L15 15M15 9L9 15`],
  ["add", "Plus", "add more new", "M12 5V19M5 12H19"],
  ["info", "Information", "info about help i", `${DISC}M12 11.25V16.25${dot(12, 7.9)}`],
  ["question", "Question", "help ask why", `${DISC}M9.4 9.5A2.65 2.65 0 1 1 13.2 11.9C12.4 12.3 12 12.8 12 13.6${dot(12, 16.6)}`],
  ["warning", "Warning", "attention danger alert careful", `M10.3 4.3L2.9 17.2A2 2 0 0 0 4.6 20.2H19.4A2 2 0 0 0 21.1 17.2L13.7 4.3A2 2 0 0 0 10.3 4.3ZM12 9.25V13.25${dot(12, 16.6)}`],

  ["person", "Person", "man woman user profile contact", `${round(12, 7.6, 3.9)}M4.5 20.5A7.6 6.2 0 0 1 19.5 20.5`],
  ["people", "People", "team group users family", `${round(9, 8, 3.6)}M2.5 20A6.6 5.8 0 0 1 15.5 20M15.2 4.6A3.6 3.6 0 0 1 15.2 11.4M18 14.9A6.6 5.8 0 0 1 21.5 20`],
  ["smile", "Smile", "happy face glad", `${DISC}M8.3 14A4.3 4.3 0 0 0 15.7 14${dot(9, 9.5)}${dot(15, 9.5)}`],
  ["thumb", "Thumb up", "like good yes agree", "M7 10.5L10.6 3.6A1.1 1.1 0 0 1 11.6 3A2.4 2.4 0 0 1 13.9 5.7L13.4 9.25H18.6A2 2 0 0 1 20.55 11.7L19 18.4A2.4 2.4 0 0 1 16.7 20.25H7M7 10.5V20.25M7 10.5H4.5A1 1 0 0 0 3.5 11.5V19.25A1 1 0 0 0 4.5 20.25H7"],
  ["heart", "Heart", "love like care health", "M12 20.5C5.9 16.1 2.75 12.8 2.75 8.9A4.9 4.9 0 0 1 12 6.6A4.9 4.9 0 0 1 21.25 8.9C21.25 12.8 18.1 16.1 12 20.5Z"],
  ["star", "Star", "favourite best rating", "M12 3L14.75 8.7L21 9.6L16.5 14L17.55 20.25L12 17.3L6.45 20.25L7.5 14L3 9.6L9.25 8.7Z"],

  ["house", "House", "home building live", "M3 11.25L12 3.5L21 11.25M5.5 9.25V18.5A2 2 0 0 0 7.5 20.5H16.5A2 2 0 0 0 18.5 18.5V9.25M9.75 20.5V15A1 1 0 0 1 10.75 14H13.25A1 1 0 0 1 14.25 15V20.5"],
  ["building", "Building", "office company city tower", "M5.5 20.75V5A1.75 1.75 0 0 1 7.25 3.25H13.75A1.75 1.75 0 0 1 15.5 5V20.75M15.5 10.25H17.25A1.75 1.75 0 0 1 19 12V20.75M3.25 20.75H20.75M9 7.25H12M9 11.25H12M9 15.25H12"],
  ["factory", "Factory", "industry plant works production", "M3.25 20.5V10.75L8.75 14V10.75L14.25 14L15 4.4A1 1 0 0 1 16 3.5H18.6A1 1 0 0 1 19.6 4.4L20.75 20.5ZM7.25 17.25H8.25M11.5 17.25H12.5M15.75 17.25H16.75"],
  ["shop", "Shop", "store market sale", "M4.5 11V18.75A1.75 1.75 0 0 0 6.25 20.5H17.75A1.75 1.75 0 0 0 19.5 18.75V11M5 3.5H19L21 8.4A2.3 2.3 0 0 1 16.5 9.2A2.3 2.3 0 0 1 12 9.2A2.3 2.3 0 0 1 7.5 9.2A2.3 2.3 0 0 1 3 8.4ZM9.5 20.5V15H14.5V20.5"],
  ["school", "School", "learn course study graduation education hat", "M12 4.5L22 9.25L12 14L2 9.25ZM6.25 11.5V16.25C7.5 17.9 9.5 18.75 12 18.75C14.5 18.75 16.5 17.9 17.75 16.25V11.5M22 9.25V15"],

  ["truck", "Truck", "delivery transport lorry shipping", `${round(7.25, 17, 2.35)}${round(17.25, 17, 2.35)}M4.9 17H3.75A1.25 1.25 0 0 1 2.5 15.75V6.75A1.25 1.25 0 0 1 3.75 5.5H13.25A1.25 1.25 0 0 1 14.5 6.75V17M9.6 17H14.9M14.5 9.25H18L21.5 13V15.75A1.25 1.25 0 0 1 20.25 17H19.6`],
  ["car", "Car", "drive vehicle auto travel parking", `${round(6.75, 16.75, 2.25)}${round(17.25, 16.75, 2.25)}M4.5 16.75H3.5A1 1 0 0 1 2.5 15.75V13.2A2 2 0 0 1 4 11.3L5 11L7 7.05A2 2 0 0 1 8.8 6H14.3A2 2 0 0 1 16 6.9L18.9 11L20.1 11.35A2 2 0 0 1 21.5 13.25V15.75A1 1 0 0 1 20.5 16.75H19.5M9 16.75H15M5 11H18.9`],
  ["boat", "Boat", "ship sail sea water travel", "M3 16.25H21L19.5 19.2A2.3 2.3 0 0 1 17.45 20.5H6.55A2.3 2.3 0 0 1 4.5 19.2ZM11.5 16.25V3C15.2 5.3 17.8 8.7 18.75 13H11.5M8.25 7C6.3 8.6 5.1 10.6 4.6 13H8.25Z"],
  ["bicycle", "Bicycle", "bike cycle ride", `${round(6, 15.5, 3.75)}${round(18, 15.5, 3.75)}M6 15.5L9.25 8.75H15.5L11.75 15.25L8.5 6.25M7 6.25H10M18 15.5L14.75 5H17.25`],
  ["suitcase", "Suitcase", "travel work business bag job", "M5 7.5H19A2 2 0 0 1 21 9.5V18A2 2 0 0 1 19 20H5A2 2 0 0 1 3 18V9.5A2 2 0 0 1 5 7.5ZM8.5 7.5V5.75A1.75 1.75 0 0 1 10.25 4H13.75A1.75 1.75 0 0 1 15.5 5.75V7.5M3 12.75H21"],

  ["box", "Box", "package parcel product cube", "M12 2.75L20 7.1V16.9L12 21.25L4 16.9V7.1ZM4.2 7.2L12 11.5L19.8 7.2M12 11.5V21.25M8 4.95L15.9 9.3"],
  ["gift", "Gift", "present birthday surprise", "M4.5 11.5V18.75A1.75 1.75 0 0 0 6.25 20.5H17.75A1.75 1.75 0 0 0 19.5 18.75V11.5M4 7.5H20A.75 .75 0 0 1 20.75 8.25V11.5H3.25V8.25A.75 .75 0 0 1 4 7.5ZM12 7.5V20.5M12 7.5C8.5 7.5 6.75 6.4 6.75 4.9A2 2 0 0 1 8.9 3C10.8 3 12 5 12 7.5C12 5 13.2 3 15.1 3A2 2 0 0 1 17.25 4.9C17.25 6.4 15.5 7.5 12 7.5Z"],
  ["bag", "Bag", "shopping buy shop", "M5.9 7.75H18.1L19.5 18.85A1.7 1.7 0 0 1 17.8 20.75H6.2A1.7 1.7 0 0 1 4.5 18.85ZM8.5 11V6.75A3.5 3.5 0 0 1 15.5 6.75V11"],
  ["cart", "Cart", "shopping buy trolley shop", `M2.5 3.75H4.2A1 1 0 0 1 5.2 4.55L7.1 14.7A1 1 0 0 0 8.1 15.5H17.6A1 1 0 0 0 18.55 14.75L20.4 7.75H5.8${round(8.75, 19.5, 1.4)}${round(16.75, 19.5, 1.4)}`],
  ["tool", "Tool", "wrench spanner repair service fix", "M20.2 7L16.9 10.3L13.7 7.1L17 3.8A5.3 5.3 0 0 0 10.2 10.6L3.6 17.2A2.26 2.26 0 0 0 6.8 20.4L13.4 13.8A5.3 5.3 0 0 0 20.2 7Z"],
  ["gear", "Gear", "settings machine setup engine", `M10.55 5.25L10.76 2.78L13.24 2.78L13.45 5.25A6.9 6.9 0 0 1 15.74 6.20L17.64 4.61L19.39 6.36L17.80 8.26A6.9 6.9 0 0 1 18.75 10.55L21.22 10.76L21.22 13.24L18.75 13.45A6.9 6.9 0 0 1 17.80 15.74L19.39 17.64L17.64 19.39L15.74 17.80A6.9 6.9 0 0 1 13.45 18.75L13.24 21.22L10.76 21.22L10.55 18.75A6.9 6.9 0 0 1 8.26 17.80L6.36 19.39L4.61 17.64L6.20 15.74A6.9 6.9 0 0 1 5.25 13.45L2.78 13.24L2.78 10.76L5.25 10.55A6.9 6.9 0 0 1 6.20 8.26L4.61 6.36L6.36 4.61L8.26 6.20A6.9 6.9 0 0 1 10.55 5.25Z${round(12, 12, 3)}`],
  ["bolt", "Bolt", "power energy electricity lightning fast", "M13 2.75L4.75 13.5H11L10 21.25L19.25 9.75H12.5Z"],
  ["plug", "Plug", "power electricity connect", "M9 2.75V8M15 2.75V8M5.5 8H18.5M7 8V11A5 5 0 0 0 17 11V8M12 16V21.25"],
  ["bulb", "Bulb", "idea light tip lamp", "M9 16.5C9 14.4 6 13.4 6 9.25A6 6 0 0 1 18 9.25C18 13.4 15 14.4 15 16.5ZM9.5 19H14.5M11 21.25H13"],

  ["sun", "Sun", "weather light day summer energy", `${round(12, 12, 4)}M12 2.5V4.5M12 19.5V21.5M2.5 12H4.5M19.5 12H21.5M5.3 5.3L6.7 6.7M17.3 17.3L18.7 18.7M5.3 18.7L6.7 17.3M17.3 6.7L18.7 5.3`],
  ["moon", "Moon", "night sleep dark", "M20.25 14.2A8.6 8.6 0 1 1 9.8 3.75A6.9 6.9 0 0 0 20.25 14.2Z"],
  ["cloud", "Cloud", "weather sky online", "M7 18.75A4.5 4.5 0 0 1 6.6 9.8A5.9 5.9 0 0 1 17.9 10.6A4.1 4.1 0 0 1 17.4 18.75Z"],
  ["drop", "Drop", "water rain liquid", "M12 2.75C12 2.75 18.5 9.2 18.5 14.5A6.5 6.5 0 0 1 5.5 14.5C5.5 9.2 12 2.75 12 2.75ZM9 14.75A3.1 3.1 0 0 0 11.75 17.75"],
  ["flame", "Flame", "fire hot heat gas", "M12 21.25A6.6 6.6 0 0 0 18.6 14.6C18.6 10.4 14.6 8.4 14.2 2.9C10.8 4.3 9.4 7.2 9.8 10.4C8.6 9.9 8 9 7.9 7.9C6.3 9.6 5.4 12 5.4 14.6A6.6 6.6 0 0 0 12 21.25Z"],
  ["leaf", "Leaf", "plant nature green eco", "M6.6 17.4C2.6 11 7.5 4 20 4C20.5 15.5 13.5 21 6.6 17.4ZM4 20.5C6 15.5 9.5 11.8 14 9.75"],
  ["tree", "Tree", "forest nature wood fir", "M12 3L17.25 9.75H15L19 15.5H5L9 9.75H6.75ZM12 15.5V21"],
  ["mountain", "Mountain", "nature hike landscape top", "M2.75 19.25L9.25 7L13.2 14.4L15.5 11L21.25 19.25Z"],

  ["lock", "Lock", "safe closed private password", "M6.5 10.5H17.5A2 2 0 0 1 19.5 12.5V18.75A2 2 0 0 1 17.5 20.75H6.5A2 2 0 0 1 4.5 18.75V12.5A2 2 0 0 1 6.5 10.5ZM8 10.5V7.25A4 4 0 0 1 16 7.25V10.5M12 14.5V16.75"],
  ["key", "Key", "access password door open", `${round(8.25, 15.75, 4.75)}M11.6 12.4L20.5 3.5M17 7L20 10M14.25 9.75L16.5 12`],
  ["shield", "Shield", "safe guard warranty protect", "M12 2.75C14.2 4.4 16.8 5.3 19.75 5.4V11.5C19.75 16.1 16.9 19.5 12 21.25C7.1 19.5 4.25 16.1 4.25 11.5V5.4C7.2 5.3 9.8 4.4 12 2.75ZM8.75 11.9L11.1 14.25L15.25 9.75"],
  ["eye", "Eye", "see look view visible", `M2.5 12C4.6 7.8 8 5.6 12 5.6C16 5.6 19.4 7.8 21.5 12C19.4 16.2 16 18.4 12 18.4C8 18.4 4.6 16.2 2.5 12Z${round(12, 12, 3)}`],
  ["search", "Search", "find look magnifier zoom", `${round(10.5, 10.5, 6.75)}M15.5 15.5L20.5 20.5`],

  ["camera", "Camera", "photo picture", `M4.75 7.25H7.1A1.5 1.5 0 0 0 8.4 6.5L9.3 5A1.5 1.5 0 0 1 10.6 4.25H13.4A1.5 1.5 0 0 1 14.7 5L15.6 6.5A1.5 1.5 0 0 0 16.9 7.25H19.25A2 2 0 0 1 21.25 9.25V17.75A2 2 0 0 1 19.25 19.75H4.75A2 2 0 0 1 2.75 17.75V9.25A2 2 0 0 1 4.75 7.25Z${round(12, 13.25, 3.75)}`],
  ["photo", "Photo", "picture image gallery", `M5.5 3.75H18.5A2.25 2.25 0 0 1 20.75 6V18A2.25 2.25 0 0 1 18.5 20.25H5.5A2.25 2.25 0 0 1 3.25 18V6A2.25 2.25 0 0 1 5.5 3.75ZM3.5 17L8.6 11.9A1.5 1.5 0 0 1 10.7 11.9L19 20.2M14 15.2L15.4 13.8A1.5 1.5 0 0 1 17.5 13.8L20.75 17${round(15.5, 8.25, 1.25)}`],
  ["play", "Play", "video film start", `${DISC}M10 8.4L15.75 12L10 15.6Z`],
  ["music", "Music", "note song sound", `${round(6.25, 17.75, 2.75)}${round(16.75, 15.5, 2.75)}M9 17.75V5.75L19.5 3.5V15.5`],
  ["megaphone", "Megaphone", "news announcement loud speaker", "M4.5 9H8.5L18 4.25V18.75L8.5 14H4.5A1.5 1.5 0 0 1 3 12.5V10.5A1.5 1.5 0 0 1 4.5 9ZM6.75 14L8 19.5H11L10 14.75M21.25 9.75V13.25"],

  ["chart", "Chart", "bars graph numbers statistics", "M3.75 3.75V18.25A2 2 0 0 0 5.75 20.25H20.25M8.5 16V12.5M13 16V7M17.5 16V9.75"],
  ["trend", "Growth", "trend up line graph rise", "M3 17L9 11L13 15L21 7M15.25 7H21V12.75"],
  ["pie", "Share", "pie chart part circle", "M10.75 4.5A8.25 8.25 0 1 0 19.5 13.25H10.75ZM14.5 3.25A7.75 7.75 0 0 1 20.75 9.5H14.5Z"],
  ["file", "File", "document page paper", "M13.5 2.75H7.25A2.25 2.25 0 0 0 5 5V19A2.25 2.25 0 0 0 7.25 21.25H16.75A2.25 2.25 0 0 0 19 19V8.25ZM13.5 2.75V6.5A1.75 1.75 0 0 0 15.25 8.25H19M8.75 13H15.25M8.75 16.75H12.75"],
  ["folder", "Folder", "files archive", "M3 7A2.25 2.25 0 0 1 5.25 4.75H8.9A2 2 0 0 1 10.4 5.4L11.75 7H18.75A2.25 2.25 0 0 1 21 9.25V17A2.25 2.25 0 0 1 18.75 19.25H5.25A2.25 2.25 0 0 1 3 17Z"],
  ["book", "Book", "read manual guide story", "M12 6.5C10 4.9 7 4.25 3 4.5V18.5C7 18.25 10 18.9 12 20.5C14 18.9 17 18.25 21 18.5V4.5C17 4.25 14 4.9 12 6.5ZM12 6.5V20.5"],
  ["pencil", "Pencil", "write edit draw", "M4 20L5 15.5L16 4.5A2.12 2.12 0 0 1 19.5 8L8.5 19ZM13.75 6.75L17.25 10.25"],
  ["link", "Link", "chain connect address", "M10 14A4 4 0 0 0 15.8 14.2L19 11A4.07 4.07 0 0 0 13.2 5.2L11.8 6.6M14 10A4 4 0 0 0 8.2 9.8L5 13A4.07 4.07 0 0 0 10.8 18.8L12.2 17.4"],
  ["wifi", "Wi-Fi", "wireless internet network signal", `M2.75 9A13.5 13.5 0 0 1 21.25 9M6 12.6A8.9 8.9 0 0 1 18 12.6M9.2 16.1A4.3 4.3 0 0 1 14.8 16.1${dot(12, 19.3)}`],
  ["printer", "Printer", "print paper", "M7 8V3.5H17V8M7 17H5A2 2 0 0 1 3 15V10A2 2 0 0 1 5 8H19A2 2 0 0 1 21 10V15A2 2 0 0 1 19 17H17M7 13.5H17V20.5H7Z"],

  ["card", "Card", "payment credit bank money", "M5 4.75H19A2.25 2.25 0 0 1 21.25 7V17A2.25 2.25 0 0 1 19 19.25H5A2.25 2.25 0 0 1 2.75 17V7A2.25 2.25 0 0 1 5 4.75ZM2.75 9.5H21.25M6.5 15H10"],
  ["coins", "Coins", "money price cost save", "M19.5 6.25A7.5 3 0 1 1 4.5 6.25A7.5 3 0 1 1 19.5 6.25ZM4.5 6.25V12A7.5 3 0 0 0 19.5 12V6.25M4.5 12V17.75A7.5 3 0 0 0 19.5 17.75V12"],
  ["tag", "Tag", "price label offer", `M3.5 5.25V11.2A2 2 0 0 0 4.1 12.6L11.9 20.4A2 2 0 0 0 14.7 20.4L20.4 14.7A2 2 0 0 0 20.4 11.9L12.6 4.1A2 2 0 0 0 11.2 3.5H5.25A1.75 1.75 0 0 0 3.5 5.25Z${round(8, 8, 1.1)}`],
  ["trophy", "Trophy", "cup win prize best award", "M7.5 3.5H16.5V9A4.5 4.5 0 0 1 7.5 9ZM7.5 5.25H4.25V6.5A3.5 3.5 0 0 0 7.6 10M16.5 5.25H19.75V6.5A3.5 3.5 0 0 1 16.4 10M12 13.5V20.5M8.25 20.5H15.75"],
  ["medal", "Medal", "award quality certificate best", `${round(12, 9, 5.5)}M8.4 13.2L7 21.25L12 18.25L17 21.25L15.6 13.2`],
  ["flag", "Flag", "goal target country mark", "M5.5 21.25V3.75M5.5 4.5C8 3.2 10 3.4 12.3 4.5C14.6 5.6 16.6 5.8 19 4.7V13.2C16.6 14.3 14.6 14.1 12.3 13C10 11.9 8 11.7 5.5 13"],
  ["cup", "Cup", "coffee tea drink break", "M4 9H17V15A4.5 4.5 0 0 1 12.5 19.5H8.5A4.5 4.5 0 0 1 4 15ZM17 10.5H18A2.75 2.75 0 0 1 18 16H16.9M8 3.25V5.75M13 3.25V5.75"],
  ["food", "Food", "fork knife eat restaurant meal", "M7 21V3M3.75 3V7.5A3.25 3.25 0 0 0 10.25 7.5V3M18.25 21V3C15.2 4.7 13.75 8.6 13.75 13.75H18.25"],

  ["to-right", "Arrow right", "next forward way", "M4 12H20M13.5 5.5L20 12L13.5 18.5"],
  ["to-left", "Arrow left", "back before way", "M20 12H4M10.5 5.5L4 12L10.5 18.5"],
  ["to-top", "Arrow up", "way rise", "M12 20V4M5.5 10.5L12 4L18.5 10.5"],
  ["to-bottom", "Arrow down", "way fall", "M12 4V20M5.5 13.5L12 20L18.5 13.5"],
  ["out", "Arrow out", "external open link diagonal", "M6 18L18 6M8.5 6H18V15.5"],
  ["again", "Again", "refresh cycle repeat reload", "M20 4.75V9.5H15.25M4 19.25V14.5H8.75M19.6 9.5A8 8 0 0 0 5.1 8M4.4 14.5A8 8 0 0 0 18.9 16"],
  ["download", "Download", "save get file", "M12 3.5V15.25M7 10.5L12 15.5L17 10.5M4 16.5V18.5A2 2 0 0 0 6 20.5H18A2 2 0 0 0 20 18.5V16.5"],
];

/** Points for one unit of the grid, so that an icon is 36 points large at first. */
const UNIT = 1.5;
const LINE = 1.6;

/** The path of an icon in a square of any size, for blocks that show one. */
export const iconPath = (id: string, x: number, y: number, size: number, stroke: string): Element => {
  const d = DRAWINGS.find(([own]) => own === id)![3];
  const el: Element = { type: "path", id: "it", d, fill: "none", stroke, stroke_width: Math.round((size / 24) * LINE * 100) / 100, line_cap: "round", line_join: "round" };
  const { id: _id, ...sized } = applyCommand({ version: 1, pages: [{ elements: [el] }] }, { op: "resize", id: "it", x, y, w: size, h: size, from: { x: 0, y: 0, w: 24, h: 24 } }).pages[0].elements[0];
  return sized as Element;
};
/** An icon fills its box: what people select is what they see. */
const icon = ([id, name, words, d]: Drawing): Block => {
  const from = ownBox({ type: "path", d })!;
  return {
    id: `icon-${id}`, name, words, group: "icons", size: { w: from.w * UNIT, h: from.h * UNIT }, keepRatio: true, form: [],
    make: (_, { w, look }) => iconPath(id, (-from.x * w) / from.w, (-from.y * w) / from.w, (24 * w) / from.w, look.accent),
  };
};
export const ICONS: Block[] = DRAWINGS.map(icon);
