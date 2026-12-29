// The site is only files. This runs for the front page alone, to send the longer address to the short one.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== "terminal-quest.zsrobinson.com") return env.ASSETS.fetch(request);
    url.protocol = "https:";
    url.hostname = "quest.zsrobinson.com";
    return Response.redirect(url, 301);
  },
};
