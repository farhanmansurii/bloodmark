/** What can go into the template, the images and fonts that it uses, and the place where files can be dropped. */

import { useEffect, useState } from "react";
import { CropMarks, Icon, Menu, toast } from "@bloodmark/react/ui";
import { chooseFor, isFont, isPage, isSheet, isUsable, openSheet, removeAndTell } from "./files";
import { Insert } from "./Insert";
import { openThese } from "./open";
import { useStore } from "./store";

/** A small picture of the file. A font shows its own letters. */
function Thumb({ name, uri }: { name: string; uri: string }) {
  const [family, setFamily] = useState("");
  useEffect(() => {
    if (!isFont(name)) return;
    const face = new FontFace(`pg ${name}`, `url("${uri}")`);
    face.load().then(() => { document.fonts.add(face); setFamily(face.family); }, () => setFamily(""));
    return () => void document.fonts.delete(face);
  }, [name, uri]);
  return isFont(name) ? <i className="pg-thumb" style={{ fontFamily: family && `"${family}"` }}>Aa</i> : <img className="pg-thumb" src={uri} alt="" />;
}

/** `fonts/Inter-Regular.ttf` without its folder. */
const short = (name: string) => name.slice(name.lastIndexOf("/") + 1);

export function FileStrip() {
  const files = useStore((s) => s.files);
  const names = Object.keys(files);
  return (
    <div className="pg-files" role="group" aria-label="Insert, images and fonts">
      <Insert />
      {names.map((name) => (
        <Menu
          key={name} size="s" label={`${name}, image or font`}
          items={[{ label: "Replace", icon: "upload", onSelect: () => void chooseFor(name) }, { label: "Remove", icon: "trash", onSelect: () => removeAndTell(name) }]}
        ><Thumb name={name} uri={files[name]} /><span className="pg-file-name" data-tip={name.length > 20 ? name : undefined}>{short(name)}</span></Menu>
      ))}
    </div>
  );
}

const isJson = (name: string) => /\.json$/i.test(name);

function drop(files: File[]) {
  const sheet = files.find(({ name }) => isSheet(name));
  if (sheet) return openSheet(sheet);
  const usable = files.filter(({ name }) => isJson(name) || isPage(name) || isUsable(name));
  const other = files.filter((file) => !usable.includes(file));
  if (usable.length) void openThese(usable);
  if (other.length) {
    toast(other.length === 1 ? `${other[0].name} cannot be used` : `${other.length} files cannot be used`, {
      note: "Images can be PNG, JPG, WebP, GIF or SVG, and fonts TTF, OTF or WOFF. A template or data is a JSON file, and a template can also be an HTML page. Excel and CSV files make one PDF for each line.", tone: "problem",
    });
  }
}

/** Shows where files go while someone drags them over the window. They can be dropped anywhere. */
export function DropZone() {
  const [over, setOver] = useState<"json" | "files" | null>(null);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");
    const move = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "copy";
      // Before the drop, the browser tells only the type of a file, not its name.
      setOver([...event.dataTransfer!.items].some((item) => item.type === "application/json") ? "json" : "files");
    };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setOver(null); };
    const end = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(null);
      drop([...event.dataTransfer!.files]);
    };
    addEventListener("dragover", move);
    addEventListener("dragleave", leave);
    addEventListener("drop", end);
    return () => {
      removeEventListener("dragover", move);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", end);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="pg-drop" role="status">
      <div>
        <CropMarks />
        <Icon name={over === "json" ? "file" : "image"} size={20} />
        <h3>{over === "json" ? "Drop to open the file" : "Drop to add to the template"}</h3>
        <p>{over === "json" ? "JSON with pages opens as the template. Other JSON opens as the data." : "Images and fonts go to the files of the template."}</p>
      </div>
    </div>
  );
}
