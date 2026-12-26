import patterns from "./service-ads.json" with { type: "json" };
const phone = new RegExp(patterns.phone);
const service = new RegExp(patterns.service);

// A phone number alone can also be an accession number or a book identifier.
export function serviceAd(title) {
  return phone.test(title) && service.test(title);
}
