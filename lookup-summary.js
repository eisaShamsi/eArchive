import { parseIdentifier, resolveIdentifier } from "./identifier-import.js";
import { attachSummary, describeResult } from "./summary-language.js";
import { locales } from "./ui-language.js";

const labels = {
  lookup: [
    "ابحث عن ملخص بالمعرّف",
    "Find a summary by identifier",
    "Rechercher un résumé par identifiant",
    "Buscar resumen por identificador",
    "按标识符查找摘要",
  ],
  privacy: [
    "يُرسل هذا المعرّف فقط إلى فهارس المراجع عند البحث.",
    "Only this identifier is sent to catalogues when you search.",
    "Seul cet identifiant est envoyé aux catalogues lors de la recherche.",
    "Solo se envía este identificador a los catálogos al buscar.",
    "查询时仅向目录服务发送此标识符。",
  ],
  loading: [
    "جارٍ التحقق من وجود ملخص مطابق…",
    "Checking for a matching summary…",
    "Recherche d’un résumé correspondant…",
    "Buscando un resumen que coincida…",
    "正在查找匹配的摘要…",
  ],
  credit: [
    "مصدر الملخص",
    "Summary from",
    "Source du résumé",
    "Fuente del resumen",
    "摘要来源",
  ],
  notFound: [
    "لم نجد ملخصًا مطابقًا لهذا المعرّف في الفهارس التي فُحصت.",
    "No matching summary was found in the catalogues checked.",
    "Aucun résumé correspondant dans les catalogues consultés.",
    "No se encontró un resumen coincidente en los catálogos consultados.",
    "在已查询的目录中未找到与该标识符匹配的摘要。",
  ],
  network: [
    "تعذّر التحقق من بعض الفهارس. أعد المحاولة لاحقًا.",
    "Some catalogues were unavailable. Try again later.",
    "Certains catalogues sont indisponibles. Réessayez plus tard.",
    "Algunos catálogos no están disponibles. Inténtalo más tarde.",
    "部分目录暂不可用，请稍后重试。",
  ],
  timeout: [
    "انتهت مهلة البحث. أعد المحاولة.",
    "Search timed out. Try again.",
    "Délai de recherche dépassé. Réessayez.",
    "Se agotó el tiempo de búsqueda. Inténtalo de nuevo.",
    "查询超时，请重试。",
  ],
};

// Only accept explicit identifiers and recognized DOI / PubMed URLs. Do not
// derive a PMID from a page number or look up a chapter by its parent's ISBN.
export function summaryIdentifier(record) {
  const refs = Array.isArray(record.refs)
    ? record.refs.slice(0, 24).map((r) => r?.[1])
    : [];
  for (const [kind, raw] of [
    ["pmid", record.pmid],
    ["doi", record.doi || record.DOI],
  ]) {
    const parsed = parseIdentifier(raw, kind);
    if (parsed) return parsed;
    for (const link of [record.url, ...refs]) {
      if (typeof link !== "string" || !/^https?:\/\//i.test(link)) continue;
      const id = parseIdentifier(link, kind);
      if (id) return id;
    }
  }
  if (
    record.format &&
    !["book", "ebook", "translations"].includes(record.format)
  )
    return null;
  return parseIdentifier(record.isbn || record.code, "isbn");
}

export function offerSummaryLookup(root, record, allowNetwork) {
  const id = summaryIdentifier(record);
  const dialog = root.closest("dialog");
  if (!id || !dialog) return;
  const current = describeResult(
    record,
    document.documentElement.lang.split("-")[0],
  );
  if (
    !["catalogue", "excerpt"].includes(current.kind) ||
    (current.pending && current.pending.kind !== "excerpt")
  )
    return;
  const controls = document.createElement("div");
  controls.className = "summaryLookup";
  controls.translate = false;
  const button = document.createElement("button");
  button.type = "button";
  const note = document.createElement("small");
  const status = document.createElement("small");
  status.setAttribute("role", "status");
  controls.append(button, note, status);
  root.after(controls);
  const session = new AbortController();
  const observer = new MutationObserver(() => {
    if (!controls.isConnected || !root.isConnected) stop();
    else render();
  });
  function stop() {
    session.abort();
    observer.disconnect();
  }
  dialog.addEventListener("close", stop, {
    once: true,
    signal: session.signal,
  });
  observer.observe(dialog, { childList: true });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  let state = "",
    provider = "";
  function render() {
    const i = Math.max(
      0,
      locales.indexOf(document.documentElement.lang.split("-")[0]),
    );
    controls.lang = locales[i];
    controls.dir = i ? "ltr" : "rtl";
    button.textContent = labels.lookup[i];
    button.hidden = note.hidden = !!provider;
    button.disabled = state === "loading";
    const code = document.createElement("bdi");
    code.dir = "ltr";
    code.textContent = id.kind.toUpperCase() + " " + id.value;
    note.replaceChildren(code, " · " + labels.privacy[i]);
    status.textContent = provider
      ? labels.credit[i] + " · " + provider
      : state
        ? labels[state][i]
        : "";
  }
  button.onclick = async () => {
    if (state === "loading" || provider || session.signal.aborted) return;
    state = "loading";
    render();
    const timeout = AbortSignal.timeout(19000);
    const signal = AbortSignal.any([session.signal, timeout]);
    try {
      const result = await resolveIdentifier(id, {
        signal,
        requireSummary: true,
      });
      signal.throwIfAborted();
      if (!root.isConnected || !dialog.open) return;
      const found = result.record;
      // Replace only the displayed text. Keep the original citation, record,
      // and cross-check evidence untouched. Translation is still opt-in.
      attachSummary(
        root,
        {
          ...record,
          summary: found.summary,
          summaryKind: found.summaryKind,
          brief: found.brief,
          publicSummary: result.provider !== "eArchive",
        },
        allowNetwork,
      );
      provider = result.provider;
    } catch (err) {
      if (session.signal.aborted) return;
      state =
        timeout.aborted || err.message === "timeout"
          ? "timeout"
          : err.message === "notFound"
            ? "notFound"
            : "network";
    }
    render();
  };
  render();
}
