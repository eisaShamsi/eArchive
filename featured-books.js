import { emiratiBooks } from "./emirati-books.js";
import editions from "./international-books.json" with { type: "json" };
import { fold } from "./search-intent.js";

// The numeric ID identifies the Arabic edition in Hindawi's catalogue.
// The year is the date of that edition, not the original publication.
export const internationalBooks = editions.map(({ aliases, ...r }) => ({
  ...r,
  publisher: "مؤسسة هنداوي",
  language: "العربية",
  category: "كتب عالمية",
  type: "الكتب",
  format: "book",
  summary: r.brief[0],
  catalogueAliases: [
    ...aliases,
    r.translator,
    "Hindawi",
    "كتب عالمية",
    ...r.brief,
  ].filter(Boolean),
  refs: [
    ["مؤسسة هنداوي", `https://www.safahat.org/books/${r.id}/`],
    ["مؤسسة هنداوي · PDF", `https://downloads.hindawi.org/books/${r.id}.pdf`],
  ],
  offers: [],
}));
// RIS uses a comma to delimit the family name, including compound names.
// Store only verified names and identifiers, independently of shop offers.
const namesForCitation = new Map([
  ["سلطان بن محمد القاسمي", "القاسمي, سلطان بن محمد"],
  ["محمد بن راشد آل مكتوم", "آل مكتوم, محمد بن راشد"],
  ["طه حسين", "حسين, طه"],
  ["تشارلز ديكنز", "ديكنز, تشارلز"],
  ["ليو تولستوي", "تولستوي, ليو"],
  ["أمين سلامة", "سلامة, أمين"],
  ["محمود محمود", "محمود, محمود"],
]);
export const featuredBooks = [...emiratiBooks, ...internationalBooks].map(
  (book) => ({
    ...book,
    citation: {
      url: book.refs[0][1],
      author: namesForCitation.get(book.author),
      translator: namesForCitation.get(book.translator),
      isbn: book.code,
      // The official author page for the six Dubai titles is a shared catalogue.
      sharedPage: book.author === "محمد بن راشد آل مكتوم",
    },
  }),
);

// Keep the shelf order independent of the order in each collection.
const openingIds = [1068, 2013, 62042949, 97951825, 42719069];
export const highlights = openingIds.map((id) =>
  featuredBooks.find((b) => b.id === id),
);

const terms = new Map(
  featuredBooks.map((r) => [
    r.id,
    fold(
      [
        r.title,
        r.author,
        ...r.catalogueAliases,
        r.year,
        r.code,
        r.publisher,
        r.category,
      ].join(" "),
    ),
  ]),
);
export function matchesFeaturedBook(id, query) {
  const text = terms.get(id);
  if (!text) return false;
  const parts = fold(query)
    .split(" ")
    .filter((w) => !["للكاتب", "للمؤلف", "للشيخ"].includes(w));
  return parts.length > 0 && parts.every((w) => w && text.includes(w));
}
