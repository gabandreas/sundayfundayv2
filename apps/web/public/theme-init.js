(function () {
  try {
    var t = window.localStorage.getItem("erp_theme");
    var r =
      t === "light" || t === "dark"
        ? t
        : t === "system" &&
            window.matchMedia &&
            window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : t === "system"
            ? "light"
            : "dark";
    document.documentElement.setAttribute("data-theme", r);
    document.documentElement.style.colorScheme = r;
  } catch (e) {}
})();
