// Complete token alternatives used by the page index and its readers.
export const spellings = new Map(
  [
    ["sharjah", "shargah", "sharja", "sharga"],
    ["dubai", "dibai", "debai"],
    ["khaimah", "kheimah"],
    ["muscat", "muskat", "maskat", "masqat"],
    ["bahrain", "bahrein"],
    ["baghdad", "bagdad"],
    ["sind", "sindh", "scinde"],
    ["pearl", "pearls"],
  ].flatMap((group) =>
    group.map((word) => [word, [word, ...group.filter((v) => v !== word)]]),
  ),
);
