export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Try static asset first
    let response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.includes('.')) {
      // SPA fallback
      response = await env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), request));
    }
    return response;
  },
};