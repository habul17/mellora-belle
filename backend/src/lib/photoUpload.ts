import crypto from "node:crypto"

// Photos go straight from the admin's phone to Cloudinary, so large files
// never pass through this server. Cloudinary only accepts an upload signed
// with the account's secret, which stays here: the browser gets a signature
// for exactly these settings, good for one hour.
//
// CLOUDINARY_URL is on Cloudinary's dashboard: cloudinary://key:secret@cloud.
// Without it the Products page only offers pasting links, as before.
const FOLDER = "products";
const FORMATS = "jpg,jpeg,png,webp,heic,heif";

function account() {
    const found = /^cloudinary:\/\/([^:/@\s]+):([^:/@\s]+)@([a-z0-9_-]+)$/i.exec((process.env.CLOUDINARY_URL ?? "").trim());
    return found ? { key: found[1]!, secret: found[2]!, cloud: found[3]! } : null;
}

export const canUploadPhotos = () => account() !== null;

// Cloudinary's rule: every setting in alphabetical order, joined with &, then
// the secret, hashed with SHA-1.
export function signature(settings: Record<string, string>, secret: string) {
    const joined = Object.keys(settings).sort().map((name) => `${name}=${settings[name]}`).join("&");
    return crypto.createHash("sha1").update(joined + secret).digest("hex");
}

// Where to send the file, and the fields to send with it. Null when not set up.
export function photoUpload() {
    const found = account();
    if (!found) return null;

    const settings = { allowed_formats: FORMATS, folder: FOLDER, timestamp: String(Math.floor(Date.now() / 1000)) };
    return {
        url: `https://api.cloudinary.com/v1_1/${found.cloud}/image/upload`,
        fields: { ...settings, api_key: found.key, signature: signature(settings, found.secret) },
    };
}
