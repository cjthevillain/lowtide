// The offline page's theme, before it paints: the visitor's saved pick ("light" or "dark"), else the device (Auto).
// Storage can be off (private modes): then the device decides.
let saved = null;
try {
  saved = localStorage.getItem("lowtide-theme");
} catch {
  saved = null;
}
if (saved === "dark" || (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches))
  document.documentElement.dataset.theme = "dark";
