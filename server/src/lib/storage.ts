import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const PDF_BUCKET = "pdfs";

let cached: SupabaseClient | undefined;

function client(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
  cached = createClient(url, key);
  return cached;
}

export async function uploadPdf(objectKey: string, bytes: Buffer): Promise<void> {
  const { error } = await client()
    .storage.from(PDF_BUCKET)
    .upload(objectKey, bytes, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`supabase storage upload failed: ${error.message}`);
}

export async function downloadPdf(objectKey: string): Promise<Buffer> {
  const { data, error } = await client().storage.from(PDF_BUCKET).download(objectKey);
  if (error || !data) throw new Error(`supabase storage download failed: ${error?.message ?? "no data returned"}`);
  return Buffer.from(await data.arrayBuffer());
}

export async function deletePdf(objectKey: string): Promise<void> {
  const { error } = await client().storage.from(PDF_BUCKET).remove([objectKey]);
  if (error) throw new Error(`supabase storage delete failed: ${error.message}`);
}
