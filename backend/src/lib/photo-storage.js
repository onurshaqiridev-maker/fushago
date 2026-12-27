// Saves and deletes venue photos (flow 3, step 1).
// They are files in backend/uploads/. If FushaGo moves to a server without its
// own disk, change ONLY this file to use a storage service (docs/integrations.md).
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const config = require('../config');
const { HttpError } = require('./errors');

const MAX_BYTES = 1024 * 1024; // 1 MB (the website makes photos smaller before sending)
const FILE_NAME = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

// The first bytes of a file say what it really is, whatever its name claims.
function imageType(bytes) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// `dataUrl` looks like "data:image/jpeg;base64,/9j/4AAQ…". Returns the new file name.
async function savePhoto(dataUrl) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:image\/[a-z]+;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw new HttpError(400, 'Choose a photo (JPG, PNG or WebP).');
  const bytes = Buffer.from(match[1], 'base64');
  if (bytes.length > MAX_BYTES) throw new HttpError(413, 'This photo is too large (1 MB at most).');
  const type = imageType(bytes);
  if (!type) throw new HttpError(400, 'Choose a photo (JPG, PNG or WebP).');

  // We choose the name ourselves, so a file can never land outside the folder.
  const fileName = `${crypto.randomUUID()}.${type}`;
  await fs.mkdir(config.uploadsDir, { recursive: true });
  await fs.writeFile(path.join(config.uploadsDir, fileName), bytes);
  return fileName;
}

async function deletePhoto(fileName) {
  await fs.rm(path.join(config.uploadsDir, fileName), { force: true });
}

// Where the file is on the disk, or null if the name is not one of ours.
function photoPath(fileName) {
  return FILE_NAME.test(fileName) ? path.join(config.uploadsDir, fileName) : null;
}

// What we send to the front end.
const photoView = (photo) => ({ id: photo.id, url: `/api/photos/${photo.fileName}` });

module.exports = { savePhoto, deletePhoto, photoPath, photoView };
