// Keep search usable when the browser blocks persistent storage.
const memory = Object.create(null);
export const storage = new Proxy(memory, {
  get(target, key) {
    if (key === "getItem") return (name) => storage[name] ?? null;
    if (key === "setItem")
      return (name, value) => {
        storage[name] = value;
      };
    if (key === "removeItem")
      return (name) => {
        delete target[name];
        try {
          localStorage.removeItem(name);
        } catch {}
      };
    if (key in target) return target[key];
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(target, key, value) {
    target[key] = String(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      document.documentElement.dataset.temporary = "true";
    }
    return true;
  },
});
