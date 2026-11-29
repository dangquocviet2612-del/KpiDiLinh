import path from "node:path";

export async function renderTammiPng(svg: string) {
  if (process.env.VERCEL && process.platform === "linux") {
    process.env.FONTCONFIG_PATH = path.join(process.cwd(), "assets/tammi");
    process.env.FONTCONFIG_FILE = path.join(process.env.FONTCONFIG_PATH, "fonts.conf");
  }
  const {default: sharp} = await import("sharp");
  return sharp(Buffer.from(svg), {density:144}).png().toBuffer();
}
