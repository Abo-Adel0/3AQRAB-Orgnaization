document.documentElement.dataset.theme = localStorage.getItem("theme") === "light" ? "light" : "dark";
if (
  (location.pathname === "/" || location.pathname === "/index.html") &&
  /(?:^|;\s*)lang=en(?:;|$)/.test(document.cookie)
)
  location.replace("/english.html" + location.hash);
if (location.pathname === "/english.html" && !/(?:^|;\s*)lang=en(?:;|$)/.test(document.cookie))
  document.cookie = "lang=en; Max-Age=31536000; SameSite=Lax; Path=/";
