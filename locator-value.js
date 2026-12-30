export function validLocatorValue(value) {
  return (
    typeof value === "string" &&
    value.length <= 90 &&
    !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\ufffe\uffff<>]/u.test(value)
  );
}
