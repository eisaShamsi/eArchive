// These resolvers use verified public document identifiers. Neither a
// catalogue title nor an image thumbnail can identify an edition.
export function archiveLink(source, matchedPage) {
  let url;
  try {
    url = new URL(source);
  } catch {
    return;
  }
  if (
    !["https://archive.org", "https://www.archive.org"].includes(url.origin) ||
    url.username ||
    url.password
  )
    return;
  const record = url.pathname.match(
    /^\/(?:details|embed|stream)\/([a-zA-Z0-9][\w.-]{0,99})(?:\/page\/(n?\d{1,7}))?(?:\/mode\/[12]up)?\/?$/,
  );
  if (!record) return;
  const [, id, leaf] = record;
  const page =
    leaf ||
    (Number.isSafeInteger(matchedPage) && matchedPage > 0
      ? "n" + (matchedPage - 1)
      : "");
  return {
    kind: "archive",
    id,
    // /page/123 denotes a printed page, not a zero-based scan.
    printed: Boolean(page && !page.startsWith("n")),
    page: page.startsWith("n") ? Number(page.slice(1)) + 1 : undefined,
    url:
      "https://archive.org/embed/" +
      id +
      (page ? "/page/" + page + "/mode/1up" : ""),
  };
}

export function textSource(source) {
  let u;
  try {
    u = new URL(source);
  } catch {
    return;
  }
  if (u.username || u.password) return;
  if (u.origin === "https://agda.ae") {
    const path = u.pathname.match(
      /^\/(ar|en)\/archives\/(TNA\/[A-Z0-9]+\/\d+\/\d+[A-Z]?)\/?$/i,
    );
    if (!path) return;
    const lang = path[1].toLowerCase(),
      route = path[2].toUpperCase();
    const number = u.searchParams.get("page");
    return {
      kind: "agda",
      lang,
      id: route.replaceAll("/", "-"),
      page: /^[1-9]\d{0,5}$/.test(number) ? Number(number) : undefined,
      api:
        "https://agda.ae/api/catalogue-archive/" +
        route.toLowerCase() +
        "?lang=" +
        lang +
        "&status=published",
      url: "https://agda.ae/" + lang + "/archives/" + route,
    };
  }
  if (u.origin === "https://history.state.gov") {
    const match = u.pathname.match(
      /^\/historicaldocuments\/(frus[\w-]{1,80})\/([\w.-]{1,100})\/?$/,
    );
    if (!match) return;
    return {
      kind: "frus",
      id: match[2],
      api:
        "https://raw.githubusercontent.com/HistoryAtState/frus/master/volumes/" +
        match[1] +
        ".xml",
      url: u.href,
    };
  }
}
