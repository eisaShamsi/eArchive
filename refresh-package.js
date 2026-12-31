// Read tagged runs without loading a document into an editor. SAX offsets let
// us splice only the selected control contents, preserving everything around
// them (including the Word namespace declarations, comments and media).
import { SaxesParser } from "saxes";
import { strToU8, zipSync } from "fflate";
import { run, paragraphProps, paragraphRuns } from "./citation-docx.js";
import { check, maxPacked, maxExpanded, readParts } from "./refresh-zip.js";

const w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const links = "urn:earchive:links:v1";
const prefix = "eArchive:1:";
const simple = {
  sdtContent: ["r"],
  r: ["rPr", "t", "tab", "br", "cr"],
  rPr: [
    "b",
    "bCs",
    "i",
    "iCs",
    "rtl",
    "lang",
    "rFonts",
    "sz",
    "szCs",
    "noProof",
  ],
};
function val(tag, local = "val") {
  return Object.values(tag.attributes).find(
    (a) => a.uri === w && a.local === local,
  )?.value;
}
function fieldOpen(control, tag, name, stack, parser) {
  const parent = stack.at(-1);
  if (control.inContent) {
    // Never flatten a hyperlink, a revision, a bookmark, or an unknown run.
    if (!Object.hasOwn(simple, parent) || !simple[parent].includes(name))
      control.locked = true;
    if (name === "tab") control.text += "\t";
    if (name === "br" || name === "cr") {
      control.text += "\n";
      if (val(tag, "type") && val(tag, "type") !== "textWrapping")
        control.locked = true;
    }
  } else if (
    name === "tag" &&
    parent === "sdtPr" &&
    stack.length === control.depth + 2
  ) {
    const id = val(tag);
    if (control.hasTag) control.locked = true;
    control.hasTag = true;
    if (id?.startsWith(prefix)) {
      check(!control.id, "conflict");
      control.id = id.slice(prefix.length);
      check(/^(title|inline|note|bib|style)-[0-9]+$/.test(control.id));
    }
  } else if (name === "sdtContent" && parent === "sdt") {
    if (control.start || tag.isSelfClosing || parser.resolve("w") !== w)
      control.locked = true;
    control.start = parser.position;
    control.inContent = true;
  } else if (
    (name === "lock" && val(tag) !== "unlocked") ||
    [
      "dataBinding",
      "showingPlcHdr",
      "temporary",
      "text",
      "placeholderText",
    ].includes(tag.local)
  ) {
    control.locked = true;
  } else if (parent === "sdt" && !["sdtPr", "sdtEndPr"].includes(name))
    control.locked = true;
}

// Reranking a mixed-language bibliography can put Arabic in an English
// paragraph (or vice versa). Only adjust the original generated properties
// when that entire paragraph is still dedicated to this one managed field.
const paragraphStyles = {
  inline: "Citation",
  title: "SourceTitle",
  note: "FootnoteText",
  bib: "Bibliography",
  style: "Subtitle",
};
function normalized(markup) {
  return markup
    .trim()
    .replace(/>[ \t\n\r]+</g, "><")
    .replace(/\s+\/>/g, "/>");
}
function directionEdit(source, field, rtl) {
  const p = field.paragraph;
  if (
    !p ||
    !p.standard ||
    p.end - field.after > 240 ||
    field.before - p.start > 512
  )
    return;
  const style = paragraphStyles[field.id.split("-")[0]];
  const before = source.slice(p.start, field.before);
  const after = normalized(source.slice(field.after, p.end));
  const propsEnd = before.indexOf("</w:pPr>");
  if (propsEnd < 0) return;
  const offset = propsEnd + "</w:pPr>".length;
  // Older eArchive exports did not explicitly specify logical alignment.
  // Do not overwrite custom indentation, alignment or any other user styling.
  const current = normalized(before.slice(0, offset));
  if (
    current !== paragraphProps(style, !rtl) &&
    current !== paragraphProps(style, !rtl, true) &&
    current !== paragraphProps(style, rtl, true)
  )
    return;
  // The native footnote number and its leading space are never regenerated.
  const marker = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr>';
  const pre = normalized(before.slice(offset));
  const note = marker + "<w:footnoteRef/></w:r>" + run({ text: "\u00a0 " });
  if (pre !== (style === "FootnoteText" ? note : "")) return;
  if (
    after &&
    after.replace(/w:id="\d+"/, 'w:id="#"') !==
      marker + '<w:footnoteReference w:id="#"/></w:r>'
  )
    return;
  return {
    start: p.start,
    end: p.start + offset,
    value: paragraphProps(style, rtl),
  };
}

function inspect(part, source, controls, index) {
  const parser = new SaxesParser({ xmlns: true });
  const stack = [],
    active = [];
  const story =
    part === "word/document.xml"
      ? "document"
      : part === "word/footnotes.xml"
        ? "footnotes"
        : "";
  const custom = /^customXml\/item\d+\.xml$/i.test(part);
  const declarations = part === "[Content_Types].xml" || part.endsWith(".rels");
  let manifest;
  const paragraphs = [];
  parser.on("doctype", () => check(false, "protected"));
  parser.on("xmldecl", ({ encoding }) =>
    check(!encoding || /^utf-?8$/i.test(encoding)),
  );
  parser.on("opentag", (tag) => {
    const name = tag.uri === w ? tag.local : "";
    check(stack.length < 128, "tooLarge");
    if (declarations) {
      const a = tag.attributes;
      for (const value of [a.Type?.value, a.ContentType?.value]) {
        check(
          !/macroEnabled|vbaProject|digital-signature|activeX|attachedTemplate/i.test(
            value,
          ),
          "protected",
        );
      }
      if (
        part === "[Content_Types].xml" &&
        tag.local === "Override" &&
        a.PartName?.value === "/word/document.xml"
      ) {
        check(
          !index.document &&
            a.ContentType?.value ===
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
        );
        index.document = true;
      }
      if (tag.local === "Relationship") {
        const target = a.Target?.value || "";
        if (
          part === "_rels/.rels" &&
          a.Type?.value.endsWith("/officeDocument")
        ) {
          check(!index.main && /^\/?word\/document\.xml$/.test(target));
          index.main = true;
        }
        if (
          part === "word/_rels/document.xml.rels" &&
          a.Type?.value.endsWith("/customXml")
        ) {
          index.custom.add(target.replace(/^(?:\.\.)?\//, ""));
        }
      }
      if (
        tag.attributes.Id &&
        tag.attributes.Type &&
        tag.attributes.TargetMode?.value === "External"
      ) {
        check(tag.attributes.Type.value.endsWith("/hyperlink"), "protected");
      }
    }
    if (name === "documentProtection" || name === "writeProtection")
      check(false, "protected");
    if (!stack.length) {
      if (story) check(name === story);
      if (custom && tag.uri === links && tag.local === "links") {
        check(!tag.isSelfClosing);
        check(source.length <= 1024 * 1024, "tooLarge");
        manifest = { part, start: parser.position, text: "" };
      }
    } else if (manifest) check(false);
    if (story) {
      if (name === "p")
        paragraphs.push({
          start: parser.position,
          standard: parser.resolve("w") === w,
        });
      if (name === "sdt") {
        if (active.length) active.at(-1).locked = true;
        const locked =
          stack.at(-1) !== "p" ||
          stack.some(
            (s) =>
              ![
                "document",
                "body",
                "footnotes",
                "footnote",
                "tbl",
                "tr",
                "tc",
                "p",
              ].includes(s),
          );
        active.push({
          part,
          depth: stack.length,
          locked,
          text: "",
          paragraph: paragraphs.at(-1),
          before: source.lastIndexOf("<", parser.position - 1),
        });
      } else if (active.length)
        fieldOpen(active.at(-1), tag, name, stack, parser);
    }
    stack.push(name);
  });
  parser.on("text", (text) => {
    if (manifest) manifest.text += text;
    const field = active.at(-1);
    if (field?.inContent) {
      if (stack.at(-1) === "t") field.text += text;
      else if (text.trim()) field.locked = true;
    }
  });
  for (const event of ["comment", "cdata", "processinginstruction"])
    parser.on(event, () => {
      if (active.at(-1)?.inContent) active.at(-1).locked = true;
      if (manifest && stack.length) check(false);
    });
  parser.on("closetag", () => {
    const name = stack.pop();
    if (story && name === "p")
      paragraphs.pop().end = source.lastIndexOf("<", parser.position - 1);
    if (!stack.length && manifest)
      manifest.end = source.lastIndexOf("</", parser.position - 1);
    const field = active.at(-1);
    if (!field) return;
    if (name === "sdtContent" && stack.length === field.depth + 1) {
      field.end = source.lastIndexOf("</", parser.position - 1);
      field.inContent = false;
    }
    if (name === "sdt") {
      active.pop();
      field.after = parser.position;
      if (!field.id) return;
      if (!field.start || !(field.end >= field.start)) field.locked = true;
      check(!controls.has(field.id), "conflict");
      check(controls.size < 1000, "tooLarge");
      controls.set(field.id, field);
    }
  });
  parser.write(source).close();
  return manifest;
}

function replace(source, edits) {
  let cursor = 0;
  const chunks = [];
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start)) {
    check(start >= cursor && end >= start && end <= source.length, "conflict");
    chunks.push(source.slice(cursor, start), value);
    cursor = end;
  }
  chunks.push(source.slice(cursor));
  return strToU8(chunks.join(""));
}
function packageData(files) {
  check(
    files["[Content_Types].xml"] &&
      files["_rels/.rels"] &&
      files["word/document.xml"],
  );
  const controls = new Map(),
    sources = new Map();
  let metadata;
  const index = { custom: new Set() };
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  for (const [part, bytes] of Object.entries(files)) {
    if (!/\.(xml|rels)$/i.test(part)) continue;
    const source = decoder.decode(bytes);
    check(!/<!DOCTYPE/i.test(source), "protected");
    const manifest = inspect(part, source, controls, index);
    if (manifest) {
      check(!metadata, "conflict");
      metadata = manifest;
    }
    if (
      manifest ||
      part === "word/document.xml" ||
      part === "word/footnotes.xml"
    )
      sources.set(part, source);
  }
  check(index.main && index.document);
  check(metadata && index.custom.has(metadata.part), "unlinked");
  const fields = Array.from(controls.values(), ({ id, text, locked }) => ({
    id,
    text,
    locked,
  }));
  return {
    manifest: JSON.parse(metadata.text),
    fields,
    save(nextManifest, changes) {
      const edits = new Map();
      const json = JSON.stringify(nextManifest)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
      edits.set(metadata.part, [{ ...metadata, value: json }]);
      for (const [id, runs] of changes) {
        const field = controls.get(id);
        check(field && !field.locked, "conflict");
        check(
          Array.isArray(runs) &&
            runs.length &&
            runs.every((r) => typeof r?.text === "string"),
        );
        if (!edits.has(field.part)) edits.set(field.part, []);
        const { rtl, content } = paragraphRuns(runs, nextManifest.lang);
        const direction = directionEdit(sources.get(field.part), field, rtl);
        if (direction) edits.get(field.part).push(direction);
        edits.get(field.part).push({ ...field, value: content });
      }
      const next = { ...files };
      for (const [part, updates] of edits)
        next[part] = replace(sources.get(part), updates);
      check(
        Object.values(next).reduce((sum, data) => sum + data.length, 0) <=
          maxExpanded,
        "tooLarge",
      );
      const result = zipSync(next, { level: 4 });
      check(result.length <= maxPacked, "tooLarge");
      return result;
    },
  };
}

// A second Office snapshot may use different timestamps, ZIP order or
// compression. Ignore only Office document properties: the newest package
// supplies those parts on save, including any edits to author information.
function sameSnapshot(before, after) {
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (key === "docProps/core.xml" || key === "docProps/app.xml") continue;
    const x = before[key],
      y = after[key];
    if (!x || !y || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}
async function partsOf(file) {
  check(file.size <= maxPacked, "tooLarge");
  check(file.size > 0);
  const data = new Uint8Array(await file.arrayBuffer());
  check(data.length === file.size);
  return readParts(data);
}
export async function openPackage(file, previous) {
  try {
    const parts = await partsOf(file);
    if (previous) check(sameSnapshot(await partsOf(previous), parts), "stale");
    return packageData(parts);
  } catch (error) {
    if (
      ["tooLarge", "protected", "conflict", "unlinked", "stale"].includes(
        error?.message,
      )
    )
      throw error;
    throw Error("invalid");
  }
}
