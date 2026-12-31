import { strToU8, zipSync } from "fflate";
import { referenceId, textDirection } from "./word-direction.js";

// Native WordprocessingML: the note numbers are assigned by Word, not baked
// into the text. All user and catalogue content is escaped into text nodes.
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const relationships =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const parts = ["document", "styles", "footnotes", "settings"];
const locales = new Map([
  ["ar", "ar-AE"],
  ["en", "en-US"],
  ["fr", "fr-FR"],
  ["es", "es-ES"],
  ["zh", "zh-CN"],
]);
function xml(body) {
  return strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`,
  );
}
function escapeText(value) {
  return String(value ?? "")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function rels(links) {
  return xml(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links
      .map(
        ([type, target], i) =>
          `<Relationship Id="rId${i + 1}" Type="${relationships}/${type}" Target="${target}"/>`,
      )
      .join("")}</Relationships>`,
  );
}
const bold = "<w:b/><w:bCs/>";
function styles(locale) {
  const style = (
    id,
    name,
    size,
    color,
    before,
    after,
    emphasis = false,
    together = false,
  ) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>
      <w:pPr>${together ? "<w:keepNext/><w:keepLines/>" : ""}<w:spacing w:before="${before}" w:after="${after}"/>${id === "Heading1" ? '<w:outlineLvl w:val="0"/>' : ""}</w:pPr>
      <w:rPr>${emphasis ? bold : ""}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size + 2}"/></w:rPr>
    </w:style>`;
  return xml(`<w:styles xmlns:w="${word}">
    <w:docDefaults><w:rPrDefault><w:rPr>
      <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Arial"/>
      <w:lang w:val="${locale}" w:eastAsia="zh-CN" w:bidi="ar-AE"/>
    </w:rPr></w:rPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>
      <w:pPr><w:widowControl/><w:spacing w:after="100" w:line="290" w:lineRule="auto"/></w:pPr>
      <w:rPr><w:color w:val="202E2C"/><w:sz w:val="22"/><w:szCs w:val="24"/></w:rPr>
    </w:style>
    ${style("Title", "Title", 40, "000000", 0, 100, true, true)}
    ${style("Subtitle", "Subtitle", 21, "455D58", 0, 120, false, true)}
    ${style("Heading1", "heading 1", 29, "0B3932", 220, 140, true, true)}
    ${style("SourceTitle", "Source title", 23, "202E2C", 90, 30, true, true)}
    ${style("Citation", "Citation", 22, "263D39", 0, 110)}
    ${style("Bibliography", "Bibliography", 22, "202E2C", 0, 140)}
    ${style("FootnoteText", "footnote text", 19, "253532", 30, 60)}
    <w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>
  </w:styles>`);
}

export function wordText(text) {
  // Bound URLs with LRM so their trailing slash stays on the correct end
  // in Arabic Word paragraphs. Never change the underlying citation data.
  return text
    .replace(/https?:\/\/[^\s<>،]+/gu, (url) =>
      url.replace(/^(.*?)([.,;]*)$/u, "\u200e$1\u200e$2"),
    )
    .replace(/\r\n?/g, "\n")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu,
      "",
    );
}
function textRun(text, props) {
  const content = escapeText(text)
    .replace(/\r\n?|\n/g, '</w:t><w:br/><w:t xml:space="preserve">')
    .replaceAll("\t", '</w:t><w:tab/><w:t xml:space="preserve">');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${content}</w:t></w:r>`;
}

export function run({ text, italic, bold: strong }, rtl = false) {
  const props = (strong ? bold : "") + (italic ? "<w:i/><w:iCs/>" : "");
  const value = wordText(text);
  if (!rtl) return textRun(value, props);
  // Keep identifiers as distinct LTR runs. Splitting only after wordText
  // keeps the text and its digest unchanged for linked documents.
  let start = 0,
    result = "";
  for (const match of value.matchAll(referenceId)) {
    const from = match.index;
    if (from > start) result += textRun(value.slice(start, from), props);
    result += textRun(match[0], props + '<w:rtl w:val="0"/>');
    start = from + match[0].length;
  }
  if (!start || start < value.length)
    result += textRun(value.slice(start), props);
  return result;
}

export function paragraphRuns(runs, lang) {
  const text = runs.map((r) => r.text).join("");
  const rtl = textDirection(text, lang) === "rtl";
  return { rtl, content: runs.map((r) => run(r, rtl)).join("") };
}
function mark(ref) {
  return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr>${ref}</w:r>`;
}

export function paragraphProps(style, rtl, legacy = false) {
  // A logical start indent keeps the first line inside either margin.
  const edge = legacy ? (rtl ? "right" : "left") : "start";
  const hanging =
    style === "Bibliography" ? `<w:ind w:${edge}="360" w:hanging="360"/>` : "";
  // In a bidi paragraph, logical "start" is the right edge.
  const align = legacy ? "" : '<w:jc w:val="start"/>';
  return `<w:pPr><w:pStyle w:val="${style}"/>${rtl ? "<w:bidi/>" : ""}${hanging}${align}</w:pPr>`;
}

export function citationDocx({
  title,
  subtitle,
  lang,
  headings,
  entries,
  bibliography,
  bibliographyRich,
  manifest,
}) {
  const code = String(lang).split("-")[0].toLowerCase(),
    locale = locales.get(code) || "en-US";
  let controlId = 0;
  const paragraph = (
    style,
    text,
    { rich, id, prefix = "", suffix = "" } = {},
  ) => {
    const runs = rich?.length ? rich : [{ text }];
    let { rtl, content } = paragraphRuns(runs, lang);
    // Keep footnote markers and user prose outside the editable ranges.
    if (manifest && id) {
      content = `<w:sdt><w:sdtPr><w:alias w:val="eArchive"/><w:tag w:val="eArchive:1:${id}"/><w:id w:val="${++controlId}"/></w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`;
    }
    return `<w:p>${paragraphProps(style, rtl)}${prefix}${content}${suffix}</w:p>`;
  };
  const body = [],
    notes = [];
  if (title) body.push(paragraph("Title", title));
  if (subtitle) body.push(paragraph("Subtitle", subtitle, { id: "style-0" }));
  if (entries.length) body.push(paragraph("Heading1", headings.citations));
  for (const [i, entry] of entries.entries()) {
    let suffix = "";
    if (entry.note || entry.noteRich?.length) {
      const id = notes.length + 1;
      suffix = mark(`<w:footnoteReference w:id="${id}"/>`);
      const content = paragraph("FootnoteText", entry.note, {
        id: "note-" + i,
        rich: entry.noteRich,
        prefix: mark("<w:footnoteRef/>") + run({ text: "\u00a0 " }),
      });
      notes.push(`<w:footnote w:id="${id}">${content}</w:footnote>`);
    }
    if (entry.title)
      body.push(
        paragraph("SourceTitle", entry.title, { suffix, id: "title-" + i }),
      );
    body.push(
      paragraph("Citation", entry.citation, {
        id: "inline-" + i,
        rich: entry.citationRich,
        suffix: entry.title ? "" : suffix,
      }),
    );
  }
  if (bibliography.length)
    body.push(paragraph("Heading1", headings.bibliography));
  bibliography.forEach((text, i) =>
    body.push(
      paragraph("Bibliography", text, {
        id: "bib-" + i,
        rich: bibliographyRich?.[i],
      }),
    ),
  );
  const links = parts.slice(1).map((p) => [p, p + ".xml"]);
  const separatorProps =
    textDirection("", lang) === "rtl"
      ? '<w:pPr><w:bidi/><w:jc w:val="start"/></w:pPr>'
      : "";
  const custom = {};
  let extra = "";
  if (manifest) {
    links.push(["customXml", "../customXml/item1.xml"]);
    extra =
      '<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>';
    custom["customXml/item1.xml"] = xml(
      `<e:links xmlns:e="urn:earchive:links:v1">${escapeText(JSON.stringify(manifest))}</e:links>`,
    );
    custom["customXml/_rels/item1.xml.rels"] = rels([
      ["customXmlProps", "itemProps1.xml"],
    ]);
    custom["customXml/itemProps1.xml"] = xml(
      `<ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{${crypto.randomUUID().toUpperCase()}}"><ds:schemaRefs/></ds:datastoreItem>`,
    );
  }
  return zipSync({
    ...custom,
    "[Content_Types].xml":
      xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      ${parts.map((part) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${part === "document" ? "document.main" : part}+xml"/>`).join("")}
    ${extra}</Types>`),
    "_rels/.rels": rels([["officeDocument", "word/document.xml"]]),
    "word/_rels/document.xml.rels": rels(links),

    "word/styles.xml": styles(locale),
    "word/document.xml":
      xml(`<w:document xmlns:w="${word}"><w:body>${body.join("")}
      <w:sectPr><w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1260" w:right="1260" w:bottom="1260" w:left="1260" w:header="620" w:footer="620" w:gutter="0"/></w:sectPr>
    </w:body></w:document>`),
    "word/settings.xml": xml(
      `<w:settings xmlns:w="${word}"><w:footnotePr><w:numFmt w:val="decimal"/><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr></w:settings>`,
    ),
    "word/footnotes.xml": xml(`<w:footnotes xmlns:w="${word}">
      <w:footnote w:type="separator" w:id="-1"><w:p>${separatorProps}<w:r><w:separator/></w:r></w:p></w:footnote>
      <w:footnote w:type="continuationSeparator" w:id="0"><w:p>${separatorProps}<w:r><w:continuationSeparator/></w:r></w:p></w:footnote>
      ${notes.join("")}</w:footnotes>`),
  });
}
