// A JS entry point keeps this list lazy in Node and Vite. Vite serves a
// transformed JS module for JSON in development, so a dynamic JSON import
// attribute makes the browser reject the response and lose the aliases.
export { default } from "./places-ae.json" with { type: "json" };
