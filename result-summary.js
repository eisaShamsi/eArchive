import { attachSummary } from "./summary-language.js";

// Search cards are also embedded in buttons. Keep them non-interactive and
// local, including when the user has opted into online translation in detail.
export function resultSummary(record) {
  const preview = document.createElement("span");
  preview.className = "resultSummary";
  attachSummary(preview, record, { compact: true });
  return preview;
}
