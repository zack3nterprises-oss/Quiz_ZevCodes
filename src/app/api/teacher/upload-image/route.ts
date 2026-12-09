import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireTeacherApi } from "@/lib/auth/api-teacher";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const BUCKET_NAME = "question-images";

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "No image file provided." },
      { status: 400 }
    );
  }

  const ext = ALLOWED_MIME_EXT[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "Only PNG, JPG, WEBP, and GIF images are supported." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "Image must be between 1 byte and 5 MB." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const objectPath = `${auth.userId}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  // Attempt upload; if bucket wasn't created yet, try creating it once and retrying
  let { error: uploadError } = await admin.storage
    .from(BUCKET_NAME)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError && uploadError.message.toLowerCase().includes("bucket")) {
    await admin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: MAX_FILE_BYTES,
      allowedMimeTypes: Object.keys(ALLOWED_MIME_EXT),
    });
    const retry = await admin.storage
      .from(BUCKET_NAME)
      .upload(objectPath, buffer, {
        contentType: file.type,
        upsert: false,
      });
    uploadError = retry.error;
  }

  if (uploadError) {
    return NextResponse.json(
      { error: `Image upload failed: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const {
    data: { publicUrl },
  } = admin.storage.from(BUCKET_NAME).getPublicUrl(objectPath);

  return NextResponse.json({ url: publicUrl }, { status: 201 });
}
