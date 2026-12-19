import { build } from "esbuild";
import fs from "node:fs";
const files = [
  "client",
  "survey",
  "field",
  "bench",
  "dashboard",
  "sensors",
  "arduino",
].filter((f) => fs.existsSync(f + ".js"));
await build({
  stdin: {
    contents:
      files.map((k) => fs.readFileSync(k + ".js", "utf8")).join("\n;\n") +
      ";boot()",
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  target: "safari16",
  outfile: "dist/app.js",
});
