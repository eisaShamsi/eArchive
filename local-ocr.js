import manifest from "./local-ocr.json" with { type: "json" };
export const localPart = manifest.parts[0];
// Keep posting offsets stable when the background indexer catches up.
export function textParts(remote) {
  const indexed = new Set(remote.flatMap((p) => p.volumes.map((v) => v[1])));
  const volumes = localPart.volumes.map((v) => (indexed.has(v[1]) ? null : v));
  return volumes.some(Boolean)
    ? [{ ...localPart, volumes }, ...remote]
    : remote;
}
