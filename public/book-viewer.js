// Standalone book model. The front, rear, spine, page block and endpapers
// occupy their own planes around a shared origin, including while dragging.
(() => {
  const ar = document.documentElement.lang !== "en";
  const label = (arabic, english) => (ar ? arabic : english);
  const paths = {
    play: "M7 4v16l13-8z",
    pause: "M8 5v14M16 5v14",
    front: "M4 10a8 8 0 1 1 1.5 7M4 4v6h6",
    hand: "M8 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7h-1c-3 0-4.5-2-6-4l-3-5c-1-2 1-3 2.5-2L8 13",
  };
  const icon = (k) =>
    `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const logo = "/images/logo.webp";
  class BookViewer extends HTMLElement {
    constructor() {
      super();
      this.reduce = matchMedia("(prefers-reduced-motion: reduce)");
      this.rotation = !this.reduce.matches;
      this.pitch = -9;
      this.yaw = -26;
      this.ratio = 0.695;
      this.pages = 240;
      this.frame = this.frame.bind(this);
    }
    connectedCallback() {
      if (!this.initialized) this.setup();
      this.sizeObserver.observe(this.pad);
      this.visibility.observe(this);
      this.resize();
      this.draw();
    }
    disconnectedCallback() {
      this.sizeObserver.disconnect();
      this.visibility.disconnect();
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.inView = false;
      this.pointer = null;
    }
    setup() {
      this.initialized = true;
      this.innerHTML = `<div class="bv-scene">
      <div class="bv-ground"><i></i><i></i></div><div class="bv-shadow"></div>
      <div class="bv-pad" tabindex="0" role="group" aria-label="${label("نموذج الكتاب. اسحب أو استخدم الأسهم للتدوير، والمسافة لإيقاف الحركة.", "3D book. Drag or use arrows to rotate. Press space to pause.")}">
        <div class="bv-model" aria-hidden="true" dir="ltr">
          <div class="bv-plane bv-front"></div><div class="bv-plane bv-back"></div>
          <div class="bv-plane bv-spine"><span dir="auto"></span><i></i></div>
          <div class="bv-plane bv-pages"></div><div class="bv-plane bv-top"></div><div class="bv-plane bv-bottom"></div>
        </div>
      </div>
      <div class="bv-tools"><button type="button" class="bv-toggle"></button><button type="button" class="bv-reset" title="${label("عرض الغلاف الأمامي", "Front view")}" aria-label="${label("عرض الغلاف الأمامي", "Front view")}">${icon("front")}</button></div>
      <div class="bv-guide">${icon("hand")}${label("اسحب الكتاب لتدويره", "Drag the book to rotate")}</div>
    </div>`;
      this.pad = this.querySelector(".bv-pad");
      this.model = this.querySelector(".bv-model");
      this.shadow = this.querySelector(".bv-shadow");
      this.toggle = this.querySelector(".bv-toggle");
      this.toggle.onclick = () => {
        this.rotation = !this.rotation;
        this.updateControls();
        this.start();
      };
      this.querySelector(".bv-reset").onclick = () => {
        this.yaw = 0;
        this.pitch = 0;
        this.after = performance.now() + 2600;
        this.draw();
        this.start();
      };
      this.updateControls();
      const pad = this.pad;
      pad.onpointerdown = (e) => {
        if (this.pointer != null || e.button !== 0 || !e.isPrimary) return;
        this.pointer = e.pointerId;
        pad.setPointerCapture(e.pointerId);
        this.down = {
          x: e.clientX,
          y: e.clientY,
          yaw: this.yaw,
          pitch: this.pitch,
        };
        pad.classList.add("bv-active");
        e.preventDefault();
      };
      pad.onpointermove = (e) => {
        if (e.pointerId !== this.pointer) return;
        const k = 205 / Math.max(180, this.width);
        this.yaw = this.down.yaw + (e.clientX - this.down.x) * k;
        this.pitch = clamp(
          this.down.pitch - (e.clientY - this.down.y) * k * 0.75,
          -89,
          89,
        );
        this.draw();
      };
      const release = (e) => {
        if (e.pointerId !== this.pointer) return;
        this.pointer = null;
        pad.classList.remove("bv-active");
        this.after = performance.now() + 420;
        this.start();
      };
      pad.onpointerup =
        pad.onpointercancel =
        pad.onlostpointercapture =
          release;
      pad.onkeydown = (e) => {
        if (e.key === " ") {
          e.preventDefault();
          this.toggle.click();
          return;
        }
        if (
          !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
        )
          return;
        e.preventDefault();
        if (e.key === "ArrowLeft") this.yaw -= 15;
        if (e.key === "ArrowRight") this.yaw += 15;
        if (e.key === "ArrowUp") this.pitch += 12;
        if (e.key === "ArrowDown") this.pitch -= 12;
        this.pitch = clamp(this.pitch, -89, 89);
        this.after = performance.now() + 1800;
        this.draw();
        this.start();
      };
      this.sizeObserver = new ResizeObserver(() => this.resize());
      this.visibility = new IntersectionObserver((entries) => {
        this.inView = entries[entries.length - 1].isIntersecting;
        if (this.inView) this.start();
      });
    }
    updateControls() {
      this.toggle.innerHTML = icon(this.rotation ? "pause" : "play");
      this.toggle.title = this.rotation
        ? label("إيقاف الدوران", "Pause rotation")
        : label("تشغيل الدوران", "Start rotation");
      this.toggle.setAttribute("aria-label", this.toggle.title);
    }
    start() {
      if (
        !this.isConnected ||
        !this.inView ||
        !this.rotation ||
        this.raf ||
        this.pointer != null
      )
        return;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
    frame(now) {
      this.raf = 0;
      if (!this.rotation || this.pointer != null || !this.inView) return;
      const dt = Math.min(0.055, (now - this.last) / 1000);
      this.last = now;
      if (now > (this.after || 0)) {
        const speed = 16 + 12 * (1 - Math.cos((this.yaw * Math.PI) / 180));
        this.yaw = (this.yaw + dt * speed) % 360;
        this.pitch += (-9 - this.pitch) * (1 - Math.exp(-dt * 2.8));
        this.draw();
      }
      this.raf = requestAnimationFrame(this.frame);
    }
    draw() {
      this.model.style.transform = `rotateX(${this.pitch}deg) rotateY(${this.yaw}deg)`;
      const x = Math.cos((this.yaw * Math.PI) / 180);
      this.shadow.style.transform = `translateX(-50%) scaleX(${0.42 + 0.58 * Math.abs(x)})`;
      this.model.style.setProperty(
        "--gloss",
        Math.round(50 + 64 * Math.sin((this.yaw * Math.PI) / 180)) + "%",
      );
    }
    resize() {
      if (!this.pad?.clientWidth) return;
      const maxWidth = Math.min(
        this.pad.clientWidth * 0.76,
        this.pad.clientHeight * 0.94,
      );
      const h = Math.floor(
        Math.min(this.pad.clientHeight * 0.82, maxWidth / this.ratio),
      );
      this.width = Math.round(h * this.ratio);
      const depth = Math.round(
        h * clamp(0.065 + this.pages * 0.00021, 0.078, 0.205),
      );
      for (const [key, value] of Object.entries({ w: this.width, h, d: depth }))
        this.style.setProperty("--bv-" + key, value + "px");
      this.style.setProperty("--bv-font", Math.round(h * 0.038) + "px");
    }
    set book(data) {
      if (!this.initialized) this.setup();
      const { front, back, title = "", color = "#671b32", pages = 240 } = data;
      this.pages = Number(pages) || 240;
      this.style.setProperty("--binding", color);
      this.querySelector(".bv-spine span").textContent = title || "3AQRAB";
      this.ratio = 0.695;
      for (const [face, src] of [
        ["front", front],
        ["back", back],
      ]) {
        const plane = this.querySelector(".bv-" + face);
        plane.replaceChildren();
        if (src) {
          const img = new Image();
          img.alt = "";
          img.draggable = false;
          img.onload = () => {
            if (face === "front" && img.parentNode === plane) {
              this.ratio = clamp(
                img.naturalWidth / img.naturalHeight,
                0.43,
                1.4,
              );
              this.resize();
            }
          };
          img.src = src;
          plane.append(img);
        } else {
          plane.innerHTML = `<div class="bv-print"><i class="bv-foil"></i><img alt="" src="${logo}"><strong dir="auto"></strong><small>3AQRAB &nbsp; / &nbsp; EDITIONS</small></div>`;
          plane.querySelector("strong").textContent =
            face === "front" ? title : "";
        }
      }
      this.yaw = -27;
      this.pitch = -9;
      this.after = performance.now() + 650;
      this.resize();
      this.draw();
      this.start();
    }
  }
  customElements.define("aq-book", BookViewer);
})();
