// The story pane. Types Kano's marked-up text one letter at a time: {{yb:ls}} is bold yellow.
import { playSound } from "./sounds.js";

const LETTER = 25, NEWLINE = 150; // milliseconds, from the original
const SOUNDS = { "New Power": "new_command", "Ding. Dong.": "bell" };

export function parse(text) {
  const runs = [];
  const pattern = /\{\{(\w)(\w?)\w?:([\s\S]*?)\}\}/g;
  let last = 0;
  const add = (t, colour = "w", bold = false) => t && runs.push({ text: t, colour, bold });
  for (const m of text.matchAll(pattern)) {
    add(text.slice(last, m.index));
    add(m[3], m[1], m[2] === "b");
    last = m.index + m[0].length;
  }
  add(text.slice(last));
  return runs;
}

export function createStory(element) {
  const page = document.createElement("div");
  page.className = "page";
  element.append(page);
  const story = { rate: 1, clear: () => page.replaceChildren(), print, type, heading, text: () => page.textContent };

  // All the text is laid out at once and uncovered letter by letter, so words never jump to the next line half typed.
  function lay(text) {
    return parse(text).map((run) => {
      const span = document.createElement("span"), shown = document.createTextNode(""), hidden = document.createElement("span");
      span.className = `c-${run.colour}${run.bold ? " bold" : ""}`;
      hidden.className = "untold";
      hidden.textContent = run.text;
      span.append(shown, hidden);
      page.append(span);
      return { shown, hidden, text: run.text };
    });
  }

  function print(text) {
    for (const r of lay(text)) { r.shown.data = r.text; r.hidden.remove(); }
    element.scrollTop = element.scrollHeight;
  }

  function heading(text) {
    const h = document.createElement("div");
    h.className = "heading";
    h.textContent = text;
    page.append(h);
  }

  async function type(text) {
    const runs = lay(text), whole = runs.map((r) => r.text).join("");
    let clock = performance.now(), told = 0;
    for (const r of runs) {
      for (let i = 0; i < r.text.length; i++, told++) {
        if (told === 0 || (/\s/.test(whole[told - 1]) && /[a-z]/i.test(whole[told])))
          for (const [words, sound] of Object.entries(SOUNDS)) if (whole.startsWith(words, told)) playSound(sound);
        clock += (r.text[i] === "\n" ? NEWLINE : LETTER) / story.rate;
        if (clock > performance.now() + 4) {
          show(r, i + 1);
          await new Promise((next) => setTimeout(next, clock - performance.now()));
        }
      }
      show(r, r.text.length);
      r.hidden.remove();
    }
  }

  function show(r, count) {
    r.shown.data = r.text.slice(0, count);
    r.hidden.textContent = r.text.slice(count);
    const range = document.createRange();
    range.setStart(r.shown, r.shown.length);
    const bottom = range.getBoundingClientRect().bottom - element.getBoundingClientRect().bottom;
    if (bottom > -element.clientHeight * 0.08) element.scrollTop += bottom + element.clientHeight * 0.08;
  }

  return story;
}
