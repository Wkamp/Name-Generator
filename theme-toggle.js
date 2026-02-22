// runs before main content to prevent flash
(function () {
  const getTheme = () => {
    const saved = localStorage.getItem("theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  };

  const theme = getTheme();
  document.documentElement.classList.toggle("dark", theme === "dark");
  if (!localStorage.getItem("theme")) localStorage.setItem("theme", theme);
})();

// 🛡️ prevent redeclaration if script runs twice
if (!window.__themeSwitcherLoaded) {
  window.__themeSwitcherLoaded = true;

  // toggle logic
  let initThemeSwitcher = () => {
    const ICON_DARK = "/icons/sun-inv.svg";
    const ICON_LIGHT = "/icons/moon-flipped.svg";

    const updateUI = (isDark) => {
      const iconElement = document.getElementById("theme-icon");
      if (iconElement) iconElement.src = isDark ? ICON_DARK : ICON_LIGHT;

      // prism is code block library
      const prismLight = document.getElementById("prism-light");
      const prismDark = document.getElementById("prism-dark");
      if (prismLight && prismDark) {
        prismLight.disabled = isDark;
        prismDark.disabled = !isDark;
      }
    };

    const toggleTheme = (e) => {
      if (e.type === "touchstart") e.preventDefault();

      const isDark = document.documentElement.classList.toggle("dark");
      const newTheme = isDark ? "dark" : "light";

      localStorage.setItem("theme", newTheme);
      updateUI(isDark);

      // allows other .js files to listen for theme change
      window.dispatchEvent(
        new CustomEvent("themeChanged", { detail: { theme: newTheme } }),
      );
    };

    updateUI(document.documentElement.classList.contains("dark"));

    const btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("touchstart", toggleTheme, { passive: false });
      btn.addEventListener("click", toggleTheme);
    }
  };

  if (
    document.readyState === "complete" ||
    document.readyState === "interactive"
  ) {
    initThemeSwitcher();
  } else {
    document.addEventListener("DOMContentLoaded", initThemeSwitcher);
  }
}
