import { authFetch } from "./api"

// Bigger than any screen shows, and well under Cloudinary's file limit.
const LONGEST_SIDE = 3000;
const SHRINK_OVER = 8 * 1024 * 1024;

// A camera's largest files are made smaller first. A type this browser can't
// open is sent as it is.
async function smaller(file: File): Promise<Blob> {
    if (file.size <= SHRINK_OVER) return file;
    try {
        const photo = await createImageBitmap(file);
        const scale = Math.min(1, LONGEST_SIDE / Math.max(photo.width, photo.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(photo.width * scale);
        canvas.height = Math.round(photo.height * scale);
        canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);
        photo.close();
        return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.92));
    } catch {
        return file;
    }
}

// Sends one photo to Cloudinary (see backend/src/lib/photoUpload.ts) and
// returns its link.
export async function uploadPhoto(file: File): Promise<string> {
    const upload = await authFetch("/admin/photo-upload", { method: "POST" });
    if (!upload.url) throw new Error(upload.error ?? "The upload couldn't start.");

    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields as Record<string, string>)) form.append(name, value);
    form.append("file", await smaller(file), file.name);

    const response = await fetch(upload.url, { method: "POST", body: form });
    const data = await response.json();
    if (!data.secure_url) throw new Error(data.error?.message ?? "Cloudinary didn't accept it.");
    return data.secure_url;
}
