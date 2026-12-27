// Makes a photo small before it is sent: a phone photo of 5 MB becomes about 150 KB.
// Faster to send, and faster for every player who opens the venue later.
const MAX_SIDE = 1200; // pixels

// File from <input type="file"> → "data:image/jpeg;base64,…"
export async function shrinkPhoto(file) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error("This file isn't a photo we can read. Choose a JPG, PNG or WebP.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}
