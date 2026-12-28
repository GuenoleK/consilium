import assert from "node:assert/strict";
import test from "node:test";
import { creationKind, creationTitle } from "../src/features/round-table/components/CreationPanel/creations";

test("pages, images and videos open in the panel, other files stay downloads", () => {
  assert.equal(creationKind({ mediaType: "application/octet-stream", name: "accueil.html" }), "page");
  assert.equal(creationKind({ mediaType: "text/html; charset=utf-8", name: "page" }), "page");
  assert.equal(creationKind({ mediaType: "image/png", name: "a.png" }), "image");
  assert.equal(creationKind({ mediaType: "video/mp4", name: "a.mp4" }), "video");
  assert.equal(creationKind({ mediaType: "application/pdf", name: "a.pdf" }), undefined);
});

test("a file name becomes a readable title", () => {
  assert.equal(creationTitle("accueil-poterie.html"), "Accueil poterie");
  assert.equal(creationTitle(".html"), ".html");
});
