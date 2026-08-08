export function json(status: number, body: unknown, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

export function fail(status: number, error: string, detail?: unknown): Response {
  return json(status, detail === undefined ? { error } : { error, detail });
}

/** Wraps a handler so a thrown/rejected error becomes a 500 instead of an unhandled crash. */
export function asyncHandler(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await fn(req);
    } catch (err) {
      console.error("[function error]", err);
      return fail(500, "internal_error");
    }
  };
}
