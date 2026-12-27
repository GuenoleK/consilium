import assert from "node:assert/strict";
import test from "node:test";
import { createRemoteGatewayApp } from "../src/remoteGateway.js";

test("remote gateway enforces authentication, localization, rate limits, cookie stripping, and logout", async () => {
  let seenUpstreamHeaders: Headers | undefined;
  let seenTargetUrl = "";
  const app = createRemoteGatewayApp({
    username: "consilium",
    password: "super-secret-password-1234",
    apiPort: 4337,
    webPort: 5173,
    maxFailedAttempts: 2,
    windowMs: 60_000,
    fetchImpl: async (input, init) => {
      seenTargetUrl = String(input);
      seenUpstreamHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });

  const unauthFr = await app.request("http://gateway.test/", {
    headers: { accept: "text/html", "accept-language": "fr-FR,fr;q=0.9" },
  });
  assert.equal(unauthFr.status, 401);
  assert.match(await unauthFr.text(), /Connexion à Consilium/);

  const unauthApi = await app.request("http://gateway.test/api/topics");
  assert.equal(unauthApi.status, 401);

  const badLogin1 = await app.request("http://gateway.test/_consilium/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "1.2.3.4" },
    body: new URLSearchParams({ username: "consilium", password: "wrong", returnTo: "/" }),
  });
  assert.equal(badLogin1.status, 401);

  const badLogin2 = await app.request("http://gateway.test/_consilium/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "1.2.3.4" },
    body: new URLSearchParams({ username: "consilium", password: "wrong", returnTo: "/" }),
  });
  assert.equal(badLogin2.status, 401);

  const rateLimited = await app.request("http://gateway.test/_consilium/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "1.2.3.4" },
    body: new URLSearchParams({ username: "consilium", password: "super-secret-password-1234", returnTo: "/" }),
  });
  assert.equal(rateLimited.status, 429);

  const goodLogin = await app.request("http://gateway.test/_consilium/login", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-forwarded-for": "5.6.7.8",
      "x-forwarded-proto": "https",
    },
    body: new URLSearchParams({ username: "consilium", password: "super-secret-password-1234", returnTo: "/?topic=123" }),
  });
  assert.equal(goodLogin.status, 303);
  assert.equal(goodLogin.headers.get("location"), "/?topic=123");
  const cookieHeader = goodLogin.headers.get("set-cookie") || "";
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /SameSite=Strict/);
  assert.match(cookieHeader, /Secure/);
  const cookiePair = cookieHeader.split(";")[0];

  const proxied = await app.request("http://gateway.test/api/health", {
    headers: { cookie: cookiePair },
  });
  assert.equal(proxied.status, 200);
  assert.equal(seenTargetUrl, "http://127.0.0.1:4337/api/health");
  assert.equal(seenUpstreamHeaders?.get("cookie"), null);

  const logout = await app.request("http://gateway.test/_consilium/logout", {
    method: "POST",
    headers: { cookie: cookiePair },
  });
  assert.equal(logout.status, 303);
  assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/);
});
