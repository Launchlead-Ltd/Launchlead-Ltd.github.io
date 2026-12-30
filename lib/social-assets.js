"use strict";

const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const NAVY = { r: 0, g: 20, b: 100, alpha: 1 };

async function writePng(pipeline, filePath) {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await pipeline.png({ compressionLevel: 9 }).toFile(filePath);
}

async function productOnNavy(width, height, productPath) {
    const product = await sharp(productPath)
        .resize({
            width: Math.round(width * 0.72),
            height: Math.round(height * 0.78),
            fit: "inside",
            withoutEnlargement: false,
        })
        .png()
        .toBuffer();

    return sharp({
        create: {
            width,
            height,
            channels: 4,
            background: NAVY,
        },
    }).composite([{ input: product, gravity: "centre" }]);
}

async function buildSocialAssets(outputDir, productPath) {
    const imgDir = path.join(outputDir, "img");
    await fs.promises.mkdir(imgDir, { recursive: true });

    const og = await productOnNavy(1200, 630, productPath);
    await og.jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(imgDir, "og-share.jpg"));

    const icon180 = await productOnNavy(180, 180, productPath);
    await writePng(icon180, path.join(outputDir, "apple-touch-icon.png"));

    const icon192 = await productOnNavy(192, 192, productPath);
    await writePng(icon192, path.join(imgDir, "icon-192.png"));

    const icon512 = await productOnNavy(512, 512, productPath);
    await writePng(icon512, path.join(imgDir, "icon-512.png"));
}

module.exports = {
    buildSocialAssets,
};
