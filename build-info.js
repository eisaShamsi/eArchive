// Vite injects the same snapshot into both entry points and version.json.
export function buildLabel() {
  if (typeof __EARCHIVE_BUILD__ === "undefined") return "نسخة التطوير";
  const { version, build, builtAt } = __EARCHIVE_BUILD__;
  return `الإصدار ${version} · البناء ${build} · ${builtAt} (UTC)`;
}
