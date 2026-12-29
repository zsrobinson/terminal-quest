// Kano's menu for returning players. The arrow keys move between the buttons, and Enter presses one.
const make = (tag, className, ...children) => {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
};

/** Resolves to the challenge the player picks. */
export function chooseChallenge(element, { chapters, challenges, level }) {
  const last = Math.min(level + 1, Object.keys(challenges).length);
  return new Promise((choose) => {
    function button(text, press, info) {
      const b = make("button", "", String(text));
      b.onclick = press;
      if (info) b.onfocus = b.onmouseenter = () => info[0].replaceChildren(make("h2", "", info[1]), make("p", "", info[2] ?? ""));
      b.onmouseleave = () => element.contains(document.activeElement) && document.activeElement.onfocus?.();
      return b;
    }
    function show(...children) {
      element.replaceChildren(make("div", "panel", ...children));
      (element.querySelector(".grid button") ?? element.querySelector("button")).focus();
    }
    function first() {
      show(
        make("h1", "", "TERMINAL QUEST MENU"), make("p", "", "Use arrow keys to select the button"),
        button("CONTINUE STORY", () => choose(last)), button("SELECT CHAPTER", chapterMenu),
      );
    }
    function grid(title, back, from, to, open, press, name) {
      const info = make("div", "info"), buttons = make("div", "grid");
      for (let i = from; i <= to; i++) {
        const b = button(i, () => press(i), [info, ...name(i)]);
        b.disabled = i > open;
        buttons.append(b);
      }
      show(
        make("h1", "", title),
        make("div", "row", button("<- BACK", back, [info, "Press ENTER to go to the previous screen"]), buttons), info,
      );
    }
    function chapterMenu() {
      grid("CHAPTERS", first, 1, Object.keys(chapters).length, challenges[last].chapter, challengeMenu, (i) =>
        [`Chapter ${i}: ${chapters[i].title}`, `Challenge ${chapters[i].start_challenge} to Challenge ${chapters[i].end_challenge}`]);
    }
    function challengeMenu(chapter) {
      const { start_challenge, end_challenge } = chapters[chapter];
      grid("CHALLENGES", chapterMenu, start_challenge, end_challenge, last, choose, (i) => [`Challenge ${i}: ${challenges[i].title}`]);
    }

    element.onkeydown = (e) => {
      const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
      if (!x && !y) return;
      e.preventDefault();
      const centre = (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      const [ax, ay] = centre(document.activeElement);
      const ahead = [...element.querySelectorAll("button:enabled")].map((b) => {
        const [bx, by] = centre(b), along = (bx - ax) * x + (by - ay) * y, aside = Math.abs((bx - ax) * y) + Math.abs((by - ay) * x);
        return { b, along, far: along + aside * 3 };
      }).filter((c) => c.along > 4).sort((c, d) => c.far - d.far);
      ahead[0]?.b.focus();
    };
    first();
  });
}
