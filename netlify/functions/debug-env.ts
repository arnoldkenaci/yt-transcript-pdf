export default async (): Promise<Response> => {
  const candidates = [
    "NETLIFY",
    "NETLIFY_DEV",
    "AWS_LAMBDA_FUNCTION_NAME",
    "LAMBDA_TASK_ROOT",
    "AWS_EXECUTION_ENV",
    "URL",
    "DEPLOY_URL",
    "CONTEXT",
  ];
  const found: Record<string, string | null> = {};
  for (const key of candidates) found[key] = process.env[key] ?? null;
  return new Response(JSON.stringify(found, null, 2), { headers: { "content-type": "application/json" } });
};
