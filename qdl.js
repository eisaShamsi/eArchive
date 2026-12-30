export const qdlURL = "https://www.qdl.qa/en/search/site/";
export async function qdlSearch(text, page, scope, signal) {
  if (!text || /^\.+$/.test(text)) return { rows: [], more: false };
  const url = new URL(qdlURL + encodeURIComponent(text));
  if (page > 1) url.searchParams.set("page", page - 1);
  if (scope === "manuscript")
    url.searchParams.set("f[0]", "source_content_type:Manuscript");
  const r = await fetch(url, {
    signal,
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error(String(r.status));
  // Read metadata in an inert template. Never attach remote markup to the page.
  const template = document.createElement("template");
  template.innerHTML = await r.text();
  const doc = template.content;
  if (
    !doc.querySelector(
      "#search-results-list,.search-results-container,.search-no-results",
    ) &&
    !doc.textContent.includes("no results")
  )
    throw Error("QDL");
  const rows = [];
  for (const li of doc.querySelectorAll(
    "#search-results-list .search-result",
  )) {
    const a = li.querySelector("h3 a[href]");
    if (!a) continue;
    const record = new URL(a.getAttribute("href"), url);
    if (record.origin !== url.origin || !record.pathname.startsWith("/en/"))
      continue;
    const cover =
      li.querySelector(".search-result__image img")?.getAttribute("src") || "";
    const ref = li.querySelector(".search-res-ref")?.textContent.trim();
    rows.push({
      title: (a.title || a.textContent).replace(/\s+/g, " ").trim(),
      url: record.href,
      cover: cover.startsWith("https://iiif.qdl.qa/") ? cover : "",
      format: scope === "manuscript" ? "manuscript" : "records",
      category: ref || "سجل رقمي",
      excerpt: li.querySelector(".search-snippet")?.textContent,
    });
  }
  return { rows, more: !!doc.querySelector(".pager-next a") };
}
