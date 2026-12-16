/**
 * /data-flow/ – serves docs/data-flow.html unchanged, so the repository and the site share
 * one copy of the data-flow page.
 */
import type { APIRoute } from "astro";
import html from "../../../../docs/data-flow.html?raw";

export const GET: APIRoute = () =>
  new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
