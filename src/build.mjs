import { build } from "esbuild";
import fs from "node:fs";
const result = await build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  format: "cjs",
  external: ["react", "react-dom"],
  write: false,
  outfile: "client.js",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
const [js, css] = ["js", "css"].map(
  (ext) => result.outputFiles.find((x) => x.path.endsWith("." + ext)).text,
);
fs.writeFileSync(
  "client.js",
  `window.__ModuleLoader__.load({id:'@local/daydesk',factory(require){const module={exports:{}},exports=module.exports,deskStyle=${JSON.stringify(css)};\n${js}\nreturn module.exports.default;}});`,
);

await build({
  entryPoints: ["src/listener.mjs"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "listener.cjs",
  external: ["bufferutil", "utf-8-validate"],
  minify: true,
});
fs.copyFileSync("node_modules/ws/LICENSE", "LICENSE-ws");
