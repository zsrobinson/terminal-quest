// Kano's sound effects. Browsers stay silent until the player has pressed a key, which naming yourself does.
const cache = new Map();
export const played = [];
export const settings = { rate: 1, muted: false };

export function playSound(name) {
  played.push(name);
  if (settings.muted) return Promise.resolve();
  let audio = cache.get(name);
  if (!audio) cache.set(name, (audio = new Audio(`${import.meta.env.BASE_URL}sounds/${name}.mp3`)));
  audio.currentTime = 0;
  return new Promise((done) => {
    audio.onended = audio.onerror = done;
    audio.play().catch(done);
    setTimeout(done, 8000); // never leave the player waiting on a sound
  });
}
