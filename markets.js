import { archives } from "./archives.js";
import { esc, link } from "./sources.js";
const countries = {
  com: "الولايات المتحدة",
  ae: "الإمارات",
  sa: "السعودية",
  eg: "مصر",
  "co.uk": "بريطانيا",
  ca: "كندا",
  de: "ألمانيا",
  fr: "فرنسا",
  it: "إيطاليا",
  es: "إسبانيا",
  nl: "هولندا",
  ie: "أيرلندا",
  pl: "بولندا",
  se: "السويد",
  "com.be": "بلجيكا",
  be: "بلجيكا",
  "com.tr": "تركيا",
  "com.mx": "المكسيك",
  "com.br": "البرازيل",
  "co.jp": "اليابان",
  in: "الهند",
  sg: "سنغافورة",
  "com.au": "أستراليا",
  "co.za": "جنوب أفريقيا",
  at: "النمسا",
  ch: "سويسرا",
  "com.hk": "هونغ كونغ",
  "com.my": "ماليزيا",
  ph: "الفلبين",
  "com.sg": "سنغافورة",
  tw: "تايوان",
};
function branches(name, domains, path) {
  return domains.split(" ").map((s) => ({
    name: name + " " + countries[s],
    url: "https://www." + name + "." + s + path,
  }));
}
export const groups = {
  "مكتبات الكتب المستعملة والنادرة": [
    ["Bookends الإمارات", "https://bookends.ae/search?q={q}"],
    ["BookHero الإمارات", "https://bookhero.ae/search?q={q}"],
    ["World of Books", "https://www.worldofbooks.com/en-gb/search?q={q}"],
    [
      "AbeBooks",
      "https://www.abebooks.com/servlet/SearchResults?kn={q}&n=100121503",
    ],
    ["ThriftBooks", "https://www.thriftbooks.com/browse/?b.search={q}"],
    [
      "Better World Books",
      "https://www.betterworldbooks.com/search/results?q={q}",
    ],
    ["Biblio", "https://www.biblio.com/search.php?keyisbn={q}"],
    ["Alibris", "https://www.alibris.com/booksearch?keyword={q}"],
    ["AwesomeBooks", "https://www.awesomebooks.com/search?q={q}"],

    [
      "BookFinder",
      "https://www.bookfinder.com/search/?keywords={q}&used=on&submit=Search",
    ],
    ["Half Price Books", "https://www.hpb.com/search?q={q}"],
    [
      "Medimops",
      "https://www.medimops.de/produkte-C0/?fcIsSearch=1&searchparam={q}",
    ],
  ].map(([name, url]) => ({ name, url })),
  أمازون: branches(
    "amazon",
    "ae sa eg com co.uk ca de fr it es nl ie pl se com.be com.tr com.mx com.br co.jp in sg com.au co.za",
    "/s?k={q}",
  ),
  eBay: branches(
    "ebay",
    "com co.uk ca com.au de fr it es ie nl at be ch com.hk com.my ph pl com.sg tw",
    "/sch/i.html?_nkw={q}",
  ),
  "مكتبات ومتاجر أخرى": [
    ["أبجد", "https://www.abjjad.com/search?q={q}"],
    ["ألسن", "https://daralsun.com/search?q={q}"],
    ["كتب سقف", "https://saqfbooks.com/search?q={q}"],
    ["روكان", "https://roouckan.com/ar/search?q={q}"],
    ["عصير الكتب", "https://www.aseeralkotb.com/ar/search?keyword={q}"],
    ["مكتبة نور", "https://www.noor-book.com/?search_for={q}"],
    ["Blackwell’s", "https://blackwells.co.uk/bookshop/search/?keyword={q}"],
    ["Kobo", "https://www.kobo.com/us/en/search?query={q}"],
    ["Google Play Books", "https://play.google.com/store/search?q={q}&c=books"],
    ["Barnes & Noble", "https://www.barnesandnoble.com/s/{q}"],
    ["Bookshop.org", "https://bookshop.org/search?keywords={q}"],
    [
      "Internet Archive",
      "https://archive.org/search?query={q}&and[]=mediatype%3Atexts",
    ],
    [
      "HathiTrust",
      "https://catalog.hathitrust.org/Search/Home?lookfor={q}&searchtype=all",
    ],
    ["Project Gutenberg", "https://www.gutenberg.org/ebooks/search/?query={q}"],
    ["Library of Congress", "https://www.loc.gov/books/?q={q}"],
  ].map(([name, url]) => ({ name, url })),
  "الأرشيفات والمكتبات العالمية": archives
    .filter((a) => a[4])
    .map(([name, , , , url]) => ({ name, url })),
  "المخطوطات والدوريات والرسائل العلمية": [
    ["مخطوطات مكتبة الكونغرس", "https://www.loc.gov/manuscripts/?q={q}"],
    [
      "Gallica",
      "https://gallica.bnf.fr/Search?ArianeWireIndex=index&p=1&lang=EN&q={q}",
    ],
    ["DOAJ", "https://doaj.org/search/articles/{q}"],
    ["BASE", "https://www.base-search.net/Search/Results?lookfor={q}"],
    ["Google Scholar", "https://scholar.google.com/scholar?q={q}"],
    ["CORE", "https://core.ac.uk/search?q={q}"],
  ].map(([name, url]) => ({ name, url })),
  "المراجع التخصصية والأدلة": [
    [
      "أرشيف تقارير الدفاع DTIC",
      "https://archive.org/search?query=collection%3Adticarchive%20AND%20{q}",
    ],
    [
      "أدلة المستخدم",
      "https://archive.org/search?query=collection%3Amanuals%20AND%20{q}",
    ],
    ["PubMed", "https://pubmed.ncbi.nlm.nih.gov/?term={q}"],
    ["NASA", "https://ntrs.nasa.gov/search?q={q}"],
    [
      "IEEE Xplore",
      "https://ieeexplore.ieee.org/search/searchresult.jsp?queryText={q}",
    ],
  ].map(([name, url]) => ({ name, url })),
};
export const directory = Object.values(groups).flat();
export function marketplace(query, used) {
  const parts = Object.entries(groups).map(([name, stores]) => {
    const extra = !used
      ? ""
      : name === "eBay"
        ? "&LH_ItemCondition=3000%7C4000%7C5000%7C6000"
        : name === "أمازون"
          ? "&rh=p_n_condition-type%3A6461718011"
          : "";
    return `<details><summary>${name} · ${stores.length}</summary><div class="links">${stores.map((s) => `<a target="_blank" rel="noopener noreferrer" href="${esc(link(s, query) + extra)}">${s.name}</a>`).join("")}</div></details>`;
  });
  return `<div class="markets"><p>بحث خارجي في مواقع أخرى • تفتح الروابط صفحة البحث ولا تؤكد التوفّر.</p>${parts.join("")}</div>`;
}
