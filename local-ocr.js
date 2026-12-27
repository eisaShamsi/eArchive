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

// Some publishers use extensionless PDF links. Only accept the exact
// downloads already verified by the press indexer.
const downloads = new Set(
  manifest.parts.flatMap((p) =>
    p.volumes
      .filter(
        (v) => v[6] === "publisher" && v[5].includes("?sdm_process_download="),
      )
      .map((v) => v[5]),
  ),
);
export function publisherDownload(url) {
  return !!url.search && downloads.has(url.href.split("#")[0]);
}
