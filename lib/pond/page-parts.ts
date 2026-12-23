type Parts = Record<string, string | boolean | ((e: Event) => void)>;

/** A piece of the page: what it is, its class, and what goes in it. Text is only ever text. */
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, name = "", parts: Parts = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (name) element.className = name;
  if (element instanceof HTMLButtonElement) element.type = "button";
  for (const [key, value] of Object.entries(parts)) {
    if (typeof value === "function") element.addEventListener(key, value);
    else if (value === true) element.setAttribute(key, "");
    else if (value !== false) element.setAttribute(key, value);
  }
  element.append(...children);
  return element;
}
