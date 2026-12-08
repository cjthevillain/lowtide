// The offline page's theme, before it paints, by the rules in src/lib/theme.ts: the visitor's saved pick ("light",
// "dark", or "auto" for the device); with no pick, or anything else saved, dark. Storage can be off (private modes):
// then dark too. The bar colour follows the theme.
let saved = null;
try {
  saved = localStorage.getItem("lowtide-theme");
} catch {
  saved = null;
}
const dark = saved === "auto" ? matchMedia("(prefers-color-scheme: dark)").matches : saved !== "light";
if (dark) document.documentElement.dataset.theme = "dark";
for (const bar of document.querySelectorAll('meta[name="theme-color"]')) {
  bar.removeAttribute("media");
  bar.content = dark ? "#0C0D10" : "#FAFAF7";
}
