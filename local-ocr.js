import manifest from "./local-ocr.json" with { type: "json" };
export const localPart = manifest.parts[0];
// Preserve posting offsets even when only some volumes have reached the remote index.
export function textParts(remote) {
  const indexed = new Set(remote.flatMap((p) => p.volumes.map((v) => v[1])));
  const parts = [];
  for (const part of manifest.parts) {
    const volumes = part.volumes.map((v) => {
      if (indexed.has(v[1])) return null;
      indexed.add(v[1]);
      return v;
    });
    if (volumes.some(Boolean)) parts.push({ ...part, volumes, local: true });
  }
  return [...parts, ...remote];
}
