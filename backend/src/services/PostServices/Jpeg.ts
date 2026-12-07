import fs from "fs";
import path from "path";
import sharp from "sharp";

import { PUBLIC_DIR } from "../../config/paths";
import { publicFile } from "../../helpers/PublicFile";

// The Instagram takes only JPEG pictures: a PNG or WEBP of a post is converted once, next to the original ("<name>-ig.jpg"), and the
// copy is what goes to the network. A JPEG goes as it is.
export const toJpeg = async (file: string, dir: string = PUBLIC_DIR): Promise<string> => {
  if (/\.jpe?g$/i.test(file)) return file;
  const source = dir === PUBLIC_DIR ? publicFile(file) : path.join(dir, path.basename(file));
  const target = `${path.basename(file, path.extname(file))}-ig.jpg`;
  const out = path.join(dir, target);
  if (!fs.existsSync(out)) await sharp(source).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toFile(out);
  return target;
};
