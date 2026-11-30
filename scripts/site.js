// marble — site behaviour.
//
// Global nav menu (phones), the sticky local nav and its tray, in-page section
// tracking, the footer directory, scroll reveals, the hero demo, the highlights
// gallery, the "closer look" paddles, the live iOS tiles and the film dialog.
// Every part checks for its markup, so one script serves every page. Without
// JavaScript the pages are complete: the demo rests on a finished review and
// the galleries scroll by hand.

(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktopFooter = window.matchMedia("(min-width: 834px)");
  const track = (name, data) => window.marbleAnalytics?.track?.(name, data);

  // Calls back with true/false as an element enters or leaves the viewport.
  function watch(element, callback, options = {}) {
    if (!("IntersectionObserver" in window)) {
      callback(true);
      return () => {};
    }
    const observer = new IntersectionObserver(([entry]) => callback(entry.isIntersecting), options);
    observer.observe(element);
    return () => observer.disconnect();
  }

  /* ---------- global nav (phones) ---------- */

  function initGlobalNav() {
    const toggle = $("[data-gn-toggle]");
    if (!toggle) return;

    const setOpen = (open) => {
      root.classList.toggle("gn-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Menu");
    };

    toggle.addEventListener("click", () => {
      const open = !root.classList.contains("gn-open");
      setOpen(open);
      if (open) track("Mobile Menu Opened", { location: "globalnav", target: "navigation" });
    });
    $$(".gn-link").forEach((link) => link.addEventListener("click", () => setOpen(false)));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && root.classList.contains("gn-open")) {
        setOpen(false);
        toggle.focus();
      }
    });
    window.matchMedia("(min-width: 834px)").addEventListener("change", (event) => {
      if (event.matches) setOpen(false);
    });
  }

  /* ---------- local nav ---------- */

  function initLocalNav() {
    const ln = $("[data-ln]");
    const gn = $("[data-gn]");
    if (!ln) return;

    if (gn) watch(gn, (visible) => ln.classList.toggle("is-stuck", !visible));

    const toggle = $("[data-ln-toggle]", ln);
    if (toggle) {
      const setOpen = (open) => {
        root.classList.toggle("ln-open", open);
        toggle.setAttribute("aria-expanded", String(open));
      };
      toggle.addEventListener("click", () => setOpen(!root.classList.contains("ln-open")));
      $$(".ln-link", ln).forEach((link) => link.addEventListener("click", () => setOpen(false)));
      document.addEventListener("click", (event) => {
        if (root.classList.contains("ln-open") && !ln.contains(event.target)) setOpen(false);
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") setOpen(false);
      });
    }

    // In-page links: mark the section on screen.
    const links = $$(".ln-link[href^='#']", ln)
      .map((link) => ({ link, section: document.getElementById(link.getAttribute("href").slice(1)) }))
      .filter(({ section }) => section);
    if (!links.length || !("IntersectionObserver" in window)) return;

    const visible = new Set();
    const update = () => {
      const current = links.filter(({ section }) => visible.has(section)).at(0);
      links.forEach(({ link }) => {
        if (current && link === current.link) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => (entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target)));
        update();
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    links.forEach(({ section }) => observer.observe(section));
  }

  /* ---------- footer directory ---------- */

  // Columns are generated open, so the links work without JavaScript; this
  // folds them into accordions on small screens.
  function initFooter() {
    const columns = $$("[data-fd]");
    if (!columns.length) return;
    const sync = () => columns.forEach((column) => (column.open = desktopFooter.matches));
    sync();
    desktopFooter.addEventListener("change", sync);
    columns.forEach((column) =>
      $("summary", column).addEventListener("click", (event) => {
        if (desktopFooter.matches) event.preventDefault();
      }),
    );
  }

  /* ---------- reveals and on-screen state ---------- */

  function initReveal() {
    const items = $$("[data-reveal], [data-animate]");
    if (!("IntersectionObserver" in window) || reduceMotion.matches) {
      items.forEach((item) => item.classList.add("is-in"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.01 },
    );
    items.forEach((item) => observer.observe(item));
  }

  // Loops pause while their element is off screen.
  function initOffscreen() {
    $$("[data-ticker], .bento-tile").forEach((element) =>
      watch(element, (visible) => element.classList.toggle("is-offscreen", !visible)),
    );
  }

  /* ---------- Live Activity countdown ---------- */

  function initCountdown() {
    $$("[data-countdown]").forEach((node) => {
      const total = Number(node.dataset.countdown) || 90;
      const ring = node.closest(".island")?.querySelector(".ring-fg");
      let remaining = total;
      let timer = 0;
      const render = () => {
        node.textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
        ring?.style.setProperty("--off", String(100 - (remaining / total) * 100));
      };
      const tick = () => {
        remaining = remaining <= 0 ? total : remaining - 1;
        render();
      };
      render();
      if (reduceMotion.matches) return;
      watch(node, (visible) => {
        clearInterval(timer);
        if (visible) timer = setInterval(() => !document.hidden && tick(), 1000);
      });
    });
  }

  /* ---------- hero demo ---------- */

  function initDemo() {
    const demo = $("[data-demo]");
    const data = $("#demo-examples");
    if (!demo || !data) return;

    let examples;
    try {
      examples = JSON.parse(data.textContent);
    } catch {
      return;
    }

    const field = $("[data-demo-field]", demo);
    const rows = $("[data-demo-rows]", demo);
    const meta = $("[data-demo-meta]", demo);
    const title = $("[data-demo-title]", demo);
    const button = $("[data-demo-button]", demo);
    const caption = $("[data-demo-caption]", demo);
    const status = $("[data-try-status]", demo);
    const tryWrap = $("[data-try]", demo);
    const chips = $$("[data-example]", demo);

    const escape = (text) =>
      String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

    // A line with its recognised parts wrapped, in order of appearance.
    const markLine = (text, tokens = []) => {
      let html = "";
      let from = 0;
      for (const token of tokens) {
        const at = text.indexOf(token, from);
        if (at === -1) continue;
        html += escape(text.slice(from, at)) + `<span class="tok">${escape(token)}</span>`;
        from = at + token.length;
      }
      return html + escape(text.slice(from));
    };

    const renderReview = (example) => {
      meta.textContent = example.meta;
      title.textContent = example.title;
      button.textContent = example.button;
      rows.innerHTML = example.rows
        .map(
          (row, index) =>
            `<li class="demo-row" style="--r:${index}"><strong>${escape(row.name)}</strong><span>${escape(row.value)}${
              row.note ? `<em>${escape(row.note)}</em>` : ""
            }</span></li>`,
        )
        .join("");
    };

    const renderNote = (example, marked) => {
      field.innerHTML = example.lines
        .map((line, index) => `<span class="demo-line">${marked ? markLine(line, example.tokens[index]) : escape(line)}</span>`)
        .join("");
    };

    const select = (index) => {
      chips.forEach((chip, chipIndex) => chip.setAttribute("aria-pressed", String(chipIndex === index)));
      caption.textContent = examples[index].caption;
    };

    tryWrap.hidden = false;

    // Still version: jump straight to the finished review.
    const showStill = (index) => {
      select(index);
      const example = examples[index];
      renderNote(example, true);
      renderReview(example);
      demo.dataset.view = "review";
      demo.dataset.phase = "review";
      status.textContent = example.caption;
    };

    if (reduceMotion.matches) {
      chips.forEach((chip) => chip.addEventListener("click", () => showStill(Number(chip.dataset.example))));
      showStill(0);
      return;
    }

    let run = 0;
    let autoplay = true;
    let onScreen = false;
    let wake = null;

    watch(demo, (visible) => {
      onScreen = visible;
      if (visible && wake) wake();
    }, { threshold: 0.25 });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && wake) wake();
    });

    const cancelled = () => new Error("cancelled");
    const wait = (ms, token) =>
      new Promise((resolve, reject) => setTimeout(() => (token === run ? resolve() : reject(cancelled())), ms));
    const whenVisible = (token) =>
      new Promise((resolve, reject) => {
        if (token !== run) return reject(cancelled());
        if (onScreen && !document.hidden) return resolve();
        wake = () => {
          if (onScreen && !document.hidden) {
            wake = null;
            token === run ? resolve() : reject(cancelled());
          }
        };
      });

    async function play(index, token) {
      const example = examples[index];
      select(index);

      // Back to a blank note.
      demo.dataset.view = "compose";
      demo.dataset.phase = "typing";
      await wait(650, token);
      field.innerHTML = example.lines.map(() => `<span class="demo-line"></span>`).join("");
      renderReview(example);
      await wait(350, token);

      const lines = $$(".demo-line", field);
      for (let i = 0; i < example.lines.length; i += 1) {
        const text = example.lines[i];
        for (let c = 1; c <= text.length; c += 1) {
          await whenVisible(token);
          lines[i].innerHTML = `${escape(text.slice(0, c))}<span class="demo-caret"></span>`;
          const char = text[c - 1];
          await wait(char === " " ? 34 : 16 + Math.random() * 26, token);
        }
        lines[i].textContent = text;
        if (i < example.lines.length - 1) {
          lines[i + 1].innerHTML = `<span class="demo-caret"></span>`;
          await wait(220, token);
        }
      }

      // marble reads it: the parts it recognised light up.
      await wait(380, token);
      demo.dataset.phase = "reading";
      renderNote(example, true);
      const tokens = $$(".tok", field);
      for (const tok of tokens) {
        tok.classList.add("is-lit");
        await wait(130, token);
      }
      await wait(650, token);

      // Review Workout.
      demo.dataset.phase = "press";
      await wait(220, token);
      demo.dataset.view = "review";
      demo.dataset.phase = "review";
      status.textContent = example.caption;
      await wait(4600, token);
    }

    async function loop(start) {
      const token = ++run;
      let index = start;
      try {
        await whenVisible(token);
        do {
          await play(index, token);
          index = (index + 1) % examples.length;
        } while (autoplay);
      } catch {
        // A newer run took over.
      }
    }

    chips.forEach((chip) =>
      chip.addEventListener("click", () => {
        autoplay = false;
        loop(Number(chip.dataset.example));
      }),
    );

    // Start once the stage has settled in.
    setTimeout(() => loop(0), 1700);
  }

  /* ---------- highlights gallery ---------- */

  function initGallery() {
    const gallery = $("[data-gallery]");
    const controls = $("[data-gallery-controls]");
    if (!gallery || !controls) return;

    const cards = [...gallery.children];
    const dots = $$("[data-dot]", controls);
    const playButton = $("[data-play]", controls);
    const duration = 6500;
    controls.hidden = false;

    let current = 0;
    let playing = !reduceMotion.matches;
    let inView = false;
    let elapsed = 0;
    let last = 0;
    let frame = 0;
    let programmatic = 0;

    const scrollPad = () => parseFloat(getComputedStyle(gallery).scrollPaddingInlineStart) || 0;

    const setDot = (index) => {
      dots.forEach((dot, dotIndex) => {
        dot.setAttribute("aria-current", String(dotIndex === index));
        if (dotIndex !== index) dot.style.removeProperty("--p");
      });
    };

    const goTo = (index) => {
      current = (index + cards.length) % cards.length;
      elapsed = 0;
      setDot(current);
      programmatic = performance.now();
      gallery.scrollTo({
        left: cards[current].offsetLeft - scrollPad(),
        behavior: reduceMotion.matches ? "auto" : "smooth",
      });
    };

    const paint = () => {
      const dot = dots[current];
      if (dot) dot.style.setProperty("--p", playing ? String(Math.min(elapsed / duration, 1)) : "1");
    };

    const loop = (now) => {
      frame = 0;
      if (!playing || !inView || document.hidden) return;
      elapsed += last ? now - last : 0;
      last = now;
      if (elapsed >= duration) goTo(current + 1);
      paint();
      frame = requestAnimationFrame(loop);
    };

    const resume = () => {
      if (frame || !playing || !inView) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    };

    const setPlaying = (value) => {
      playing = value;
      playButton.setAttribute("aria-pressed", String(value));
      playButton.setAttribute("aria-label", value ? "Pause the highlights" : "Play the highlights");
      paint();
      if (value) resume();
    };

    playButton.addEventListener("click", () => {
      if (!playing && current === cards.length - 1 && elapsed >= duration) goTo(0);
      setPlaying(!playing);
    });
    dots.forEach((dot) =>
      dot.addEventListener("click", () => {
        setPlaying(false);
        goTo(Number(dot.dataset.dot));
      }),
    );

    // Someone scrolling the gallery themselves takes over.
    const takeOver = () => playing && setPlaying(false);
    gallery.addEventListener("pointerdown", takeOver, { passive: true });
    gallery.addEventListener("wheel", (event) => Math.abs(event.deltaX) > Math.abs(event.deltaY) && takeOver(), { passive: true });
    gallery.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        setPlaying(false);
        goTo(current + (event.key === "ArrowRight" ? 1 : -1));
      }
    });

    let scrollTimer = 0;
    gallery.addEventListener(
      "scroll",
      () => {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          if (performance.now() - programmatic < 900) return;
          const left = gallery.scrollLeft + scrollPad();
          let nearest = 0;
          cards.forEach((card, index) => {
            if (Math.abs(card.offsetLeft - left) < Math.abs(cards[nearest].offsetLeft - left)) nearest = index;
          });
          if (nearest !== current) {
            current = nearest;
            elapsed = 0;
            setDot(current);
            paint();
          }
        }, 120);
      },
      { passive: true },
    );

    watch(gallery, (visible) => {
      inView = visible;
      if (visible) resume();
    }, { threshold: 0.4 });
    document.addEventListener("visibilitychange", resume);

    setDot(0);
    setPlaying(playing);
  }

  /* ---------- a closer look: paddles ---------- */

  function initCloser() {
    const strip = $("[data-closer]");
    const paddles = $("[data-closer-paddles]");
    if (!strip || !paddles) return;
    paddles.hidden = false;
    const [prev, next] = $$("[data-paddle]", paddles);

    const update = () => {
      prev.disabled = strip.scrollLeft <= 4;
      next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 4;
    };
    $$("[data-paddle]", paddles).forEach((paddle) =>
      paddle.addEventListener("click", () => {
        const item = strip.firstElementChild;
        const step = item ? item.getBoundingClientRect().width + parseFloat(getComputedStyle(strip).columnGap || 0) : 300;
        const count = Math.max(1, Math.floor(strip.clientWidth / step) - 1);
        strip.scrollBy({ left: Number(paddle.dataset.paddle) * step * count, behavior: reduceMotion.matches ? "auto" : "smooth" });
      }),
    );
    strip.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------- film ---------- */

  function initFilm() {
    const dialog = $("[data-film]");
    if (!dialog || typeof dialog.showModal !== "function") return;
    const video = $("video", dialog);

    $$("[data-film-open]").forEach((trigger) =>
      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        if (!video.src) {
          video.poster = video.dataset.poster || "";
          video.src = video.dataset.src;
        }
        dialog.showModal();
        root.style.overflow = "hidden";
        if (!reduceMotion.matches) video.play().catch(() => {});
      }),
    );

    const close = () => dialog.close();
    $("[data-film-close]", dialog)?.addEventListener("click", close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    dialog.addEventListener("close", () => {
      video.pause();
      root.style.overflow = "";
    });
  }

  initGlobalNav();
  initLocalNav();
  initFooter();
  initReveal();
  initOffscreen();
  initCountdown();
  initDemo();
  initGallery();
  initCloser();
  initFilm();
})();
