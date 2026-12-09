// Display the viewer's own account information only in the authenticated player.
// A visible overlay is a deterrent, not a browser or OS capture restriction.
(() => {
  const positions = [[92, 6], [4, 91], [60, 34], [6, 10], [94, 85], [31, 52]];
  class LessonPlayer extends HTMLElement {
    connectedCallback() {
      if (this.events) return;
      this.events = new AbortController();
      const opts = { signal: this.events.signal };
      const mark = this.querySelector(".viewer-mark");
      const button = this.querySelector(".lesson-expand");
      let pos = 0;
      const place = () => {
        const [x, y] = positions[pos];
        mark.style.setProperty("--x", x + "%");
        mark.style.setProperty("--y", y + "%");
        pos = (pos + 1) % positions.length;
      };
      place();
      this.timer = setInterval(place, 12000);
      const active = () => document.fullscreenElement === this || document.webkitFullscreenElement === this;
      const sync = () => {
        const expanded = active() || this.classList.contains("wide-player");
        this.classList.toggle("expanded-player", expanded);
        button.setAttribute("aria-pressed", String(expanded));
        const text = expanded ? t("خروج من ملء الشاشة", "Exit fullscreen") : t("ملء الشاشة", "Fullscreen");
        button.title = text;
        button.setAttribute("aria-label", text);
      };
      const exit = async () => {
        this.classList.remove("wide-player");
        if (active()) {
          const leave = document.exitFullscreen || document.webkitExitFullscreen;
          if (leave) await leave.call(document);
        }
        sync();
      };
      button.addEventListener("click", async () => {
        if (active() || this.classList.contains("wide-player")) return exit();
        const request = this.requestFullscreen || this.webkitRequestFullscreen;
        if (request) {
          try { await request.call(this); sync(); return; } catch {}
        }
        // Some mobile browsers cannot put an arbitrary element into native fullscreen.
        this.classList.add("wide-player");
        sync();
      }, opts);
      document.addEventListener("fullscreenchange", sync, opts);
      document.addEventListener("webkitfullscreenchange", sync, opts);
      document.addEventListener("keydown", e => {
        if (e.key === "Escape" && this.classList.contains("wide-player")) exit();
      }, opts);
      sync();
    }
    disconnectedCallback() {
      clearInterval(this.timer);
      this.events?.abort();
      this.events = null;
    }
  }
  customElements.define("lesson-player", LessonPlayer);
})();
