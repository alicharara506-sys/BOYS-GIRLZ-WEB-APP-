// Bound streams before decoding so missing or dishonest Content-Length cannot bypass the cap.
export async function readRequestBytes(
  request: Pick<Request, "body" | "headers">,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > limit))
    throw new Response(
      "The submitted request is too large or has an invalid length.",
      { status: 413 },
    );
  const reader = request.body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    if (reader) {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw new Response("The submitted request is too large.", {
            status: 413,
          });
        }
        parts.push(chunk.value);
      }
    }
  } finally {
    reader?.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

export async function readJsonBody(
  request: Request,
  limit = 64 * 1024,
): Promise<unknown> {
  const bytes = await readRequestBytes(request, limit);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Response("The submitted JSON could not be read.", {
      status: 400,
    });
  }
}

export async function readFormBody(
  request: Request,
  limit: number,
): Promise<FormData> {
  const bytes = await readRequestBytes(request, limit);
  try {
    return await new Response(bytes, {
      headers: {
        "Content-Type":
          request.headers.get("Content-Type") ||
          "application/x-www-form-urlencoded",
      },
    }).formData();
  } catch {
    throw new Response("The submitted form could not be read.", {
      status: 400,
    });
  }
}
