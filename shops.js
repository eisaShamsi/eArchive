// Public, tokenless Shopify Storefront product catalogues.
export const shops = {
  rewayat: ["روايات مصرية", "rewayatmasreya.com"],
  buzz: ["BookBuzz", "bookbuzz.store"],
  fair: ["المعرض المصري للكتاب", "egbookfair.com"],
  ends: ["Bookends الإمارات", "bookends.ae"],
  hero: ["BookHero الإمارات", "bookhero.ae"],
  wob: ["World of Books بريطانيا", "www.worldofbooks.com"],
  door: ["Books2Door بريطانيا", "www.books2door.com"],
  xcess: ["BookXcess ماليزيا", "www.bookxcess.com"],
};
const grades = {
  GOOD: "جيدة",
  VERY_GOOD: "جيدة جدًا",
  LIKE_NEW: "كالجديدة",
  ACCEPTABLE: "مقبولة",
  WELL_READ: "كثيرة الاستخدام",
  FAIR: "متوسطة",
};
const tag = (p, label) =>
  p.tags
    .find((t) => t.startsWith(label))
    ?.slice(label.length)
    .trim() || "";
function product(kind, p, v) {
  const price = Number(v.price.amount);
  if (!v.availableForSale || !(price > 0) || !p.onlineStoreUrl) return;
  let author = "",
    publisher = "",
    quality = "NEW";
  const url = new URL(p.onlineStoreUrl);
  if (
    url.hostname.replace(/^www\./, "") !==
      shops[kind][1].replace(/^www\./, "") ||
    !url.pathname.includes("/products/")
  )
    return;
  if (kind === "wob") {
    const [market, grade] = v.title.split(" / ");
    if (p.productType !== "Book" || market !== "GB") return;
    quality = grade;
    author = p.handle
      .split("-book-")[1]
      ?.replace(/-\d{13}$/, "")
      .replaceAll("-", " ");
    url.pathname = "/en-gb" + url.pathname;
  } else if (kind === "ends") {
    if (p.productType !== "Book") return;
    author = p.vendor;
    quality = tag(p, "Quality - ").toUpperCase().replaceAll(" ", "_");
  } else if (kind === "hero") {
    if (
      !p.tags.includes("Used Books Dubai") ||
      p.productType !== "Reading Books"
    )
      return;
    quality = "USED";
  } else if (kind === "rewayat") author = p.vendor;
  else if (kind === "xcess") {
    author = /publisher|books|press|editions/i.test(p.productType)
      ? ""
      : p.productType;
    publisher = p.vendor;
  } else if (kind === "door") {
    if (
      !p.tags.some((t) => t.startsWith("Binding_")) &&
      !/^97[89]\d{10}$/.test(v.barcode)
    )
      return;
    author = tag(p, "Author_");
    publisher = p.vendor;
  } else {
    author = tag(p, "المؤلف:");
    publisher = p.vendor;
  }
  if (
    !quality ||
    (quality !== "NEW" && quality !== "USED" && !Object.hasOwn(grades, quality))
  )
    return;
  if (p.variants.nodes.length > 1 || kind === "wob")
    url.searchParams.set("variant", v.id.split("/").pop());
  return {
    title: p.title,
    summary: p.description,
    summaryKind: "description",
    author,
    publisher,
    url: url.href,
    price,
    currency: v.price.currencyCode,
    code: /^\d{10,13}$/.test(v.barcode) ? v.barcode : "",
    cover: p.featuredImage?.url,
    format: "book",
    condition: quality === "NEW" ? "" : "used",
    grade: grades[quality] || "",
    category: "كتاب ورقي",
  };
}
export async function shopSearch(kind, text, signal, cursor = null, code = "") {
  const term = text.replace(/[\\":()]/g, " ").trim();
  if (!term) return { rows: [], next: null };
  const title = 'title:"' + term + '"';
  const match = /^\d{10,13}$/.test(term)
    ? "barcode:" + term
    : /^\d{10,13}$/.test(code)
      ? "(" + title + " OR barcode:" + code + ")"
      : title;
  const query = `query($q:String!,$after:String) ${kind === "wob" ? "@inContext(country:GB)" : ""}{
 products(first:20,after:$after,query:$q,sortKey:RELEVANCE){
 pageInfo{hasNextPage endCursor}
 nodes{title description(truncateAt:1200) handle vendor productType tags onlineStoreUrl featuredImage{url}
 variants(first:${kind === "wob" ? 40 : 10}){nodes{id title barcode availableForSale price{amount currencyCode}}}}}}`;
  const response = await fetch(
    "https://" + shops[kind][1] + "/api/2026-01/graphql.json",
    {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        variables: { q: "available_for_sale:true AND " + match, after: cursor },
      }),
    },
  );
  if (!response.ok) throw Error(String(response.status));
  const { data, errors } = await response.json();
  if (errors?.length || !data?.products) throw Error("catalog");
  const { nodes, pageInfo } = data.products;
  return {
    rows: nodes.flatMap((p) =>
      p.variants.nodes.map((v) => product(kind, p, v)).filter(Boolean),
    ),
    next: pageInfo.hasNextPage ? pageInfo.endCursor : null,
  };
}
