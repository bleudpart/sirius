export const MAX_PHOTO_SIDE = 4000;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25_000_000;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function fitWithin(width, height, maxSide = MAX_PHOTO_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close?.() };
    } catch {
      // Safari ancien : repli sur <img>, qui applique aussi l'orientation EXIF.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Image illisible."));
      element.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function compressPhoto(file) {
  const decoded = await decode(file);
  try {
    if (ACCEPTED_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_IMAGE_BYTES
      && decoded.width * decoded.height <= MAX_IMAGE_PIXELS) return file;
    const { width, height } = fitWithin(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Compression impossible.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.source, 0, 0, width, height);
    for (const quality of [0.94, 0.85]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob || blob.type !== "image/jpeg") throw new Error("Compression JPEG impossible.");
      if (blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) return blob;
    }
    throw new Error("Photo trop volumineuse : maximum 20 Mo.");
  } finally {
    decoded.release();
  }
}
