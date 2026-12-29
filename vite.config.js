import { fileURLToPath } from "node:url";
// just-bash can read zip files with Node's zlib. The game never does, so the page ships a stub instead.
const stub = fileURLToPath(new URL("src/no-zlib.js", import.meta.url));
export default {
  base: "./",
  resolve: { alias: { "node:zlib": stub, zlib: stub } },
  build: { target: "es2022", chunkSizeWarningLimit: 3000 },
};
