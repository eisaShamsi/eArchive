// Local cues qualify a literal occurrence. They neither prove nor refute the
// researcher's claim. Keep original offsets for quotations, including OCR.
const fold = (word) =>
  word
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ı/g, "i")
    .replace(/[٠-٩۰-۹]/g, (n) => n.charCodeAt(0) & 15);

function tokens(text) {
  // Han characters do not require spaces. Elsewhere, insist on whole words.
  const parts = text.matchAll(
    /\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}\p{M}])+/gu,
  );
  const words = [];
  for (const { 0: raw, index } of parts) {
    const key = fold(raw);
    if (key) words.push({ key, index, end: index + raw.length });
  }
  return words;
}

const doubt = [
  /\b(?:vermutlich|angeblich|moglicherweise|vielleicht|unklar|talvez|provavelmente|supostamente|alegadamente|belki|muhtemelen|iddia edildi)\b/,

  /(?:^| )(?:[وف]?(?:ربما|لعل|يقال|قيل|يزعم|يعتقد|يحتمل|يرجح|هل|يبدو)|غير (?:موكد|موثق|معروف)ة?|لم (?:يثبت|يتاكد)|لا (?:يعرف|يمكن الجزم)|من المحتمل|علي الارجح|قد (?:يكون|تكون|يعود|تعود|يرجع|ترجع))(?: |$)/,
  /\b(?:may(?! (?:[0-9]|day|of |to ))|might|perhaps|possibly|probably|reportedly|allegedly|rumou?red|alleged|uncertain|unconfirmed|unclear|whether|not (?:known|clear|certain|confirmed))\b/,
  /\b(?:peut etre|aurait|semble|probablement|incertain|selon la rumeur|quizas?|posiblemente|probablemente|se dice|podria|tal vez|incierto)\b/,
  /据说|據說|可能|也许|也許|大概|似乎|是否|或许|或許|传说|傳說|尚未证实|无法确认|不确定/,
];
const negation = [
  /\b(?:nicht(?! nur\b)|niemals|keineswegs|nao(?! (?:so|apenas)\b)|nenhum|nenhuma|degil|hicbir zaman|dogmadi|olmedi|kurulmadi|acilmadi|kapanmadi|yayimlanmadi)\b/,

  /(?:^| )[وف]?(?:لم|لن|ليس|ليست|ليسوا|لا(?! (?:شك|ريب|يزال|تزال))|غير (?:صحيح|دقيق)ة?|نفي|ينفي|انكر|دون)(?: |$)/,
  /\b(?:not(?! (?:only|just)\b)|no(?! (?:doubt|[0-9])\b)|never|cannot|(?:isn|aren|wasn|weren|didn|don|doesn|can|couldn|won|wouldn|hasn|haven|hadn) t|denied|denies|false|without)\b/,
  /\b(?:pas(?! seulement\b)|jamais|aucun|aucune|ni|sans|nunca|jamas|tampoco|ninguno|ninguna|niega|nego|falso|faux)\b/,
  /并非|並非|不是|未曾|未在|未出生|没有|沒有|并未|並未|否认|否認|不曾|不在|绝非|絕非|从未|從未|并不|並不/,
];
const clauseBreak =
  /[,،，]|\b(?:but|however|whereas|mais|pero|jedoch|aber|mas|porem|fakat|ama)\b|(?:^| )(?:ولكن|لكن|بل|بينما)(?: |$)|但是|然而|不过|不過/iu;

function classify(line, words, first, last) {
  const start = words[first].index,
    end = words[last].end;
  // Do not import a denial from a neighbouring clause or sentence.
  const left = line
    .slice(words[Math.max(0, first - 6)].index, start)
    .split(clauseBreak)
    .pop();
  const right = line
    .slice(end, words[Math.min(words.length - 1, last + 6)].end)
    .split(clauseBreak)[0];
  const context = [left, line.slice(start, end), right]
    .map((s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, " "))
    .join(" ")
    .replace(/ +/g, " ");
  const question =
    (/[?؟？]$/u.test(line) && !clauseBreak.test(line.slice(end))) ||
    (line.includes("¿") &&
      line.slice(0, start).split(clauseBreak).pop().includes("¿"));
  if (question || doubt.some((re) => re.test(context))) return "uncertain";
  if (negation.some((re) => re.test(context))) return "negated";
  return "literal";
}

function excerpt(line, words, first, last) {
  if (line.length <= 360) return line;
  // Crop on token boundaries, without replacing characters or adding ellipses.
  const start = words[first].index,
    end = words[last].end;
  const room = Math.max(0, Math.floor((360 - (end - start)) / 2));
  while (first > 0 && words[first - 1].index >= start - room) first--;
  while (last + 1 < words.length && words[last + 1].end <= end + room) last++;
  return line.slice(
    start <= room ? 0 : words[first].index,
    end + room >= line.length ? line.length : words[last].end,
  );
}

export function claimContext(text, term) {
  const missing = { kind: "missing", sentence: "" };
  const wanted = tokens(String(term ?? "")).map((w) => w.key);
  if (!wanted.length) return missing;
  const source = String(text ?? "");
  let offset = 0,
    found;
  for (const match of source.matchAll(
    /[!?؟。！？؛;]+|\.(?=\s|[\p{Script=Arabic}\p{Script=Han}]|$)|\n\s*\n|$/gu,
  )) {
    const next = match.index + match[0].length;
    const line = source.slice(offset, next).trim();
    offset = next;
    const words = tokens(line);
    for (let i = 0; i <= words.length - wanted.length; i++) {
      if (!wanted.every((key, j) => words[i + j].key === key)) continue;
      const last = i + wanted.length - 1;
      const kind = classify(line, words, i, last);
      // Prefer a cautionary context. Divergent cues in the same passage
      // should invite review even if a plain occurrence was encountered first.
      if (found?.kind === kind) continue;
      const sentence = excerpt(line, words, i, last);
      if (found)
        return {
          kind: "uncertain",
          sentence: kind === "literal" ? found.sentence : sentence,
        };
      found = { kind, sentence };
      if (kind === "uncertain") return found;
    }
  }
  return found ?? missing;
}
