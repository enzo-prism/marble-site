// A local illustration of one notation format. Never send note text to analytics.
(() => {
  "use strict";
  const input = document.getElementById("note-input");
  const result = document.getElementById("note-result");
  const total = document.getElementById("note-total");
  const status = document.getElementById("copy-status");
  const pattern = /^(.+?)\s+([1-9]\d?)\s*[x×]\s*([1-9]\d{0,2})\s*@\s*(\d{1,4}(?:[.,]\d{1,3})?)\s*(kg|lb)$/i;
  const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");

  function preview() {
    const rows = document.createDocumentFragment();
    let exercises = new Set();
    let sets = 0;
    let errors = 0;
    const lines = input.value.split("\n");
    for (const [i, line] of lines.entries()) {
      if (!line.trim()) continue;
      const match = line.trim().match(pattern);
      const row = document.createElement("li");
      if (match && Number(match[4].replace(",", ".")) > 0) {
        const [, name, n, reps, weight, unit] = match;
        exercises.add(name.toLowerCase());
        sets += Number(n);
        row.textContent = [name, n + " × " + reps, weight + " " + unit.toLowerCase()].join(" · ");
      } else {
        errors++;
        row.textContent = "Line " + (i + 1) + " needs a format like Squat 5x5 @ 80 kg.";
      }
      rows.append(row);
    }
    total.textContent = [count(exercises.size, "exercise"), count(sets, "set"),
      errors ? count(errors, "line") + " to check" : ""].filter(Boolean).join(" · ");
    result.replaceChildren(rows);
    status.textContent = "";
  }

  input.readOnly = false;
  document.querySelector(".note-actions").hidden = false;
  input.addEventListener("input", preview);
  document.getElementById("note-reset").addEventListener("click", () => {
    input.value = input.defaultValue;
    preview();
    input.focus();
  });
  document.getElementById("note-copy").addEventListener("click", async () => {
    if (!input.value.trim()) {
      status.textContent = "Enter a note first.";
      return;
    }
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = "Copied.";
    } catch {
      input.focus();
      input.select();
      status.textContent = "Use Copy on the selected text.";
    }
  });
  preview();
})();
