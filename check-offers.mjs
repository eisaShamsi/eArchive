import assert from "node:assert/strict";
import { normalize, search } from "./sources.js";
import { sameBook, groupOffers } from "./comparison.js";
const book = (title, author, format, condition, price) =>
  normalize({
    title,
    author,
    format,
    condition,
    price,
    currency: "AED",
    source: "Test",
    url: "https://example.org/" + price,
  });
const selected = book("الزمن المفقود", "د .نبيل فاروق", "ebook", "", 10);
const paper = book(
  "سلسلة ملف المستقبل 13: الزمن المفقود",
  "نبيل فاروق",
  "book",
  "",
  7,
);
const used = book(
  "الزمن المفقود 13 - ملف المستقبل",
  "د. نبيل فاروق",
  "book",
  "used",
  4,
);
const other = book("الزمن المفقود", "وانغ شياوبو", "book", "", 3);
const grouped = groupOffers(selected, [selected, paper, other, used, paper]);
assert.deepEqual(
  Object.values(grouped).map((a) => a.map((x) => x.offer[1])),
  [[7], [4], [10]],
);
assert(!sameBook(paper, { ...used, title: "الزمن المفقود 14 - ملف المستقبل" }));
assert(
  sameBook(
    book("The Hobbit", "John Ronald Reuel Tolkien", "ebook", "", 22),
    book("The Hobbit by J. R. R. Tolkien", "J. R. R. Tolkien", "book", "", 18),
  ),
);
const original = globalThis.fetch;
try {
  globalThis.fetch = async (_, options) => {
    const { variables } = JSON.parse(options.body);
    assert.equal(variables.after, "previous");
    const variant = {
      title: "GB / GOOD / INTERNAL",
      price: { amount: "5", currencyCode: "GBP" },
      id: "gid://shopify/ProductVariant/123",
      availableForSale: true,
    };
    return Response.json({
      data: {
        products: {
          pageInfo: { hasNextPage: true, endCursor: "next" },
          nodes: [
            {
              title: "Sample",
              productType: "Book",
              handle: "sample-book-author-9780000000001",
              onlineStoreUrl: "https://www.worldofbooks.com/products/sample",
              variants: {
                nodes: [
                  variant,
                  { ...variant, availableForSale: false },
                  { ...variant, price: { amount: "0", currencyCode: "GBP" } },
                ],
              },
            },
          ],
        },
      },
    });
  };
  const { items, cursor } = await search(
    { name: "WoB", kind: "wob", cursor: "previous" },
    "Sample",
    undefined,
    "",
    {},
  );
  assert.equal(cursor, "next");
  assert.equal(items.length, 1);
  assert.equal(items[0].condition, "used");
  assert.equal(
    items[0].offers[0][2],
    "https://www.worldofbooks.com/en-gb/products/sample?variant=123",
  );
} finally {
  globalThis.fetch = original;
}
