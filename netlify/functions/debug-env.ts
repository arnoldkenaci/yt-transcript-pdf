export default async (): Promise<Response> => {
  return new Response(
    JSON.stringify({ arch: process.arch, platform: process.platform, versions: process.versions }, null, 2),
    { headers: { "content-type": "application/json" } },
  );
};
