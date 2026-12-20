import { build } from "vite";
import { readFile, writeFile } from "node:fs/promises";
const { output } = await build({
  build: {
    write: false,
    assetsInlineLimit: 100000,
    rolldownOptions: { output: { codeSplitting: false } },
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1200,
  },
});
const css = output.find((x) => x.fileName.endsWith(".css")).source;
const js = output
  .find((x) => x.type === "chunk")
  .code.replaceAll("</script", "<\\/script");
const notices = await readFile("THIRD_PARTY.txt", "utf8");
const html = (await readFile("index.html", "utf8"))
  .replace("</head>", () => "<style>" + css + "</style></head>")
  .replace(
    /<script type="module".*?<\/script>/,
    () => '<script type="module">' + js + "</script>",
  )
  .replace(
    "</body>",
    () =>
      "<template>" +
      notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</template></body>",
  );
await writeFile("Cadence.html", html);
