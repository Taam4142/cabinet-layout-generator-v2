import { describe, expect, it } from "vitest";
import { onlyDrawing } from "./onlyDrawing";

const REAL = `<defs><style>.C1 {stroke: #000000; stroke-width: 2500; stroke-opacity: 1.000; fill: none; fill-opacity: 1.000;}</style><clipPath id="c0"><rect x="0" y="0" width="9" height="9"/></clipPath></defs>`
  + `<rect fill="#ffffff" x="0" y="0" width="700000" height="9" fill-opacity="1.0" /><g stroke-linecap="round" fill-rule="evenodd"><path d="M 0 1000000 l 1000000 -1000000" class="C1" /><path d='M0 0' clip-path="url(#c0)"/></g>`;

describe("onlyDrawing", () => {
  it("a drawing of the DXF service stays as it is, letter by letter", () => expect(onlyDrawing(REAL)).toBe(REAL));

  it("everything that isn't a drawing goes away", () => {
    for (const bad of [
      `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<img/src="x"/onerror="alert(1)"/>`, `<svg/onload=alert(1)>`, `<meta http-equiv="refresh" content="0;url=https://x.example">`,
      `<foreignObject><body onload="alert(1)"/></foreignObject>`, `<iframe src="https://x.example"/>`, `<a href="javascript:alert(1)">x</a>`, `<animate onbegin="alert(1)"/>`, `<set attributeName="href"/>`,
      `<style>@import "https://x.example";</style>`, `<style>.C1 {fill: url(https://x.example)}</style>`, `<style>* {position: fixed}</style>`, `<base href="https://x.example"/>`, `<form action="https://x.example"><input/></form>`,
      `<!-- -->`, `<![CDATA[ ]]>`, `<?xml-stylesheet href="https://x.example"?>`, `<SCRIPT>`, `<g:script>`, `"><`, `>`, `<`, `<path d="M0 0`,
    ]) expect(onlyDrawing(bad), bad).toBe("");
  });

  it("a line keeps its shape and loses the rest", () => {
    expect(onlyDrawing(`<path d="M0 0" onclick="alert(1)" style="fill:red" class='C1' data-x="1"/>`)).toBe(`<path d="M0 0" class='C1'/>`);
    expect(onlyDrawing(`<use href="#a" xlink:href="https://x.example"/><use href="data:text/html,x"/>`)).toBe(`<use href="#a"/><use/>`);
    expect(onlyDrawing(`<rect fill="url(https://x.example)"/><rect fill="url(#a)"/>`)).toBe(`<rect/><rect fill="url(#a)"/>`);
  });

  it("nothing in it can close what is around it, or leave something open", () => {
    expect(onlyDrawing(`</g></g><path d="M0 0"/></defs>`)).toBe(`<path d="M0 0"/>`);
    expect(onlyDrawing(`<g><defs><path d="M0 0">`)).toBe(`<g><defs><path d="M0 0"></path></defs></g>`);
    expect(onlyDrawing(`<g><defs></g></defs></g>`)).toBe(`<g><defs></defs></g>`);
  });

  it("a long broken text doesn't take long", () => {
    const start = Date.now();
    for (const s of ["<", "<g ", "<path d=\"", "<style>.C1 {", " a=\"1\"", "<g" + " a=\"1\"".repeat(20000)]) onlyDrawing(s.repeat(s.length > 100 ? 1 : 50000));
    for (const rules of [".a".repeat(50000), ".a {".repeat(30000), " ".repeat(50000)]) onlyDrawing(`<style>${rules}</style>`);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
