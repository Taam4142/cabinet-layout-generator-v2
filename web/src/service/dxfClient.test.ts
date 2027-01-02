import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_AGAIN } from "../lib/why";
import { newModel } from "../model/factory";
import type { Library } from "../model/types";
import type { CabinetDxf } from "../render/cabinetDxf";
import { exportDxf, readCabinet, Refused, refusal, uploadDxf, withPartName } from "./dxfClient";

vi.mock("../lib/supabaseClient", () => ({ accessToken: async () => "my-token" }));
const detail = (text: string) => JSON.stringify({ detail: text });

describe("what the DXF service answers, in words for people", () => {
  it("its own words when the request was the reason", () => {
    expect(refusal(422, detail("This is a DWG file."))).toBe("This is a DWG file.");
    expect(refusal(413, detail("This file is bigger than 20 MB."))).toBe("This file is bigger than 20 MB.");
  });

  it("sign-in: run out is for the person, everything else for the admin", () => {
    expect(refusal(401, detail("Token expired — sign out and back in, then retry."))).toBe(SIGN_IN_AGAIN);
    expect(refusal(401, detail("Token signature mismatch"))).toBe("The DXF service doesn't accept your sign-in. Show the admin this: Token signature mismatch");
  });

  describe("a 'no' to this file, or to the person", () => {
    afterEach(() => vi.unstubAllGlobals());
    it.each([[422, true], [413, true], [401, false], [403, false], [503, false]])("%i", async (status, toTheFile) => {
      vi.stubGlobal("fetch", async () => new Response(detail("Your email isn't on the access list."), { status }));
      const e = await uploadDxf(new File([], "a.dxf")).catch((x: unknown) => x);
      expect(e instanceof Refused).toBe(toTheFile); // then the next file is tried
      if (status === 403) expect((e as Error).message).toBe("Your email isn't on the access list.");
    });
  });

  it.each([["a part", uploadDxf], ["a cabinet", readCabinet]])("%s is sent with the sign-in, else the service says no", async (_what, send) => {
    const sent = vi.fn(async (..._: Parameters<typeof fetch>) => Response.json({}));
    vi.stubGlobal("fetch", sent);
    await send(new File(["0"], "a.dxf"));
    vi.unstubAllGlobals();
    expect(sent.mock.calls[0][1]!.headers).toEqual({ Authorization: "Bearer my-token" });
  });

  describe("the drawing of a cabinet", () => {
    afterEach(() => vi.unstubAllGlobals());
    it("is sent as a file, and comes back as it is", async () => {
      const drawing = { units: "mm", lines: ["M0 0L1 1"], texts: [], dimensions: [], unread: 0 }, sent = vi.fn(async (..._: Parameters<typeof fetch>) => Response.json(drawing));
      vi.stubGlobal("fetch", sent);
      const file = new File(["0"], "EX-06.dxf");
      expect(await readCabinet(file)).toEqual(drawing);
      expect(sent.mock.calls[0]).toEqual([expect.stringMatching(/\/cabinet$/), expect.objectContaining({ method: "POST" })]);
      expect((sent.mock.calls[0][1]!.body as FormData).get("file")).toMatchObject({ name: "EX-06.dxf" });
    });
    it("no service at all: what still works", async () => {
      vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
      await expect(readCabinet(new File([], "a.dxf"))).rejects.toThrow(/DXF service/);
    });
  });

  describe("a layout as .dxf", () => {
    afterEach(() => vi.unstubAllGlobals());
    const layout = newModel("Pump house"), cabinet = { views: [{}], sheets: [] } as unknown as CabinetDxf;
    const service = (file: string) => {
      const sent = vi.fn(async (..._: Parameters<typeof fetch>) => new Response(file)), link = { download: "", click: vi.fn(), remove: () => {} };
      vi.stubGlobal("fetch", sent);
      vi.stubGlobal("document", { createElement: () => link, body: { appendChild: () => {} } });
      return { link, asked: () => JSON.parse(sent.mock.calls[0][1]!.body as string) as Record<string, unknown> };
    };

    it("with its cabinet: what is drawn where goes along, in real size", async () => {
      const { link, asked } = service("BLOCK\nCABINET_FRONT\n");
      await exportDxf(layout, {}, "1:1", cabinet);
      expect(asked()).toMatchObject({ scale: 1, cabinet, bom: [{ description: "WIRE DUCT 60X60 MM, 2 M", qty: 2 }], marks: [] });
      expect([link.download, link.click.mock.calls.length]).toEqual(["Pump_house.dxf", 1]);
    });
    it("with DIN rails: a service that can't draw them yet must not leave them out without a word", async () => {
      const m = { ...layout, rails: [{ id: "r", x_mm: 63, y_mm: 100, length_mm: 300, rot_deg: 0 }] }, old = service("BLOCK\n");
      await expect(exportDxf(m, {}, "1:1")).rejects.toThrow("The DXF service can't draw the DIN rails yet: its new version is still starting. Try again in a few minutes.");
      expect(old.link.click.mock.calls.length).toBe(0);
      const { link } = service("LAYER\nDIN_RAIL\n");
      await exportDxf(m, {}, "1:1");
      expect(link.click.mock.calls.length).toBe(1);
    });
    it("only the panel: as ever", async () => {
      const { link, asked } = service("BLOCK\n");
      await exportDxf(layout, {}, "1:100");
      expect(asked()).not.toHaveProperty("cabinet");
      expect([asked().scale, link.click.mock.calls.length]).toEqual([0.01, 1]);
    });
    it("the picture of a part stays here, and what can't be drawn goes along as a red box", async () => {
      const { asked } = service(""), gone = { id: "k1", lib_key: "gone", tag: "K1", x_mm: 100, y_mm: 100, rot_deg: 0, gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false } as const;
      await exportDxf({ ...layout, elements: [gone] }, { plc: { lib_key: "plc", source: "dxf", name: "PLC", width_mm: 70, height_mm: 100, block_ref: "b", svg_ref: "<svg/>" } }, "1:1");
      expect(asked().library).toEqual({ plc: expect.objectContaining({ block_ref: "b", confirm: false }) });
      expect(JSON.stringify(asked())).not.toContain("<svg/>");
      expect(asked().marks).toHaveLength(1);
    });
    it("a service that doesn't know cabinets yet gives the panel alone: no file, and people are told", async () => {
      const { link } = service("BLOCK\n");
      await expect(exportDxf(layout, {}, "1:1", cabinet)).rejects.toThrow("The DXF service can't draw the cabinet yet: its new version is still starting. Try again in a few minutes.");
      expect(link.click).not.toHaveBeenCalled();
    });
    it("one that doesn't know parts on doors yet would leave them out: no file either", async () => {
      const doors = { ...cabinet, views: [{}, { door: [] }] } as unknown as CabinetDxf, { link } = service("BLOCK\nCABINET_FRONT\n");
      await expect(exportDxf(layout, {}, "1:1", doors)).rejects.toThrow("The DXF service can't draw the parts on the doors yet: its new version is still starting. Try again in a few minutes.");
      expect(link.click).not.toHaveBeenCalled();
      const now = service("BLOCK\nCABINET_FRONT\nDOOR_PARTS\n");
      await exportDxf(layout, {}, "1:1", doors);
      expect(now.link.click).toHaveBeenCalledTimes(1);
    });
    it("the same for fans and filters", async () => {
      const sides = { ...cabinet, views: [{ view: "front" }, { view: "left", door: [] }] } as unknown as CabinetDxf, { link } = service("BLOCK\nCABINET_FRONT\nDOOR_PARTS\n");
      await expect(exportDxf(layout, {}, "1:1", sides)).rejects.toThrow("The DXF service can't draw the fans and filters yet: its new version is still starting. Try again in a few minutes.");
      expect(link.click).not.toHaveBeenCalled();
      const now = service("BLOCK\nCABINET_FRONT\nSIDE_PARTS\n");
      await exportDxf(layout, {}, "1:1", sides);
      expect(now.link.click).toHaveBeenCalledTimes(1);
    });
  });

  it("a problem of the service: what to do, and its words for the admin", () => {
    expect(refusal(500, detail("KeyError: 'x'"))).toMatch(/^The DXF service has a problem\. Try again in a minute\..*: KeyError: 'x'$/);
  });

  it("never the web page of a host in front of it", () => {
    for (const status of [404, 502]) {
      const text = refusal(status, "<!DOCTYPE html><html><body>Bad Gateway</body></html>");
      expect(text).not.toContain("<");
      expect(text).toContain(`status ${status}`);
    }
    expect(refusal(422, JSON.stringify({ detail: [{ loc: ["body"], msg: "field required" }] }))).toContain("status 422"); // FastAPI's own check
  });

  it("names the part instead of its file", () => {
    const library = {
      a: { lib_key: "a", source: "dxf", name: "PLC FC6A", width_mm: 1, height_mm: 1, block_ref: "abc12", svg_ref: "" },
      b: { lib_key: "b", source: "dxf", name: "Relay", width_mm: 1, height_mm: 1, block_ref: "abc1", svg_ref: "" },
      c: { lib_key: "c", source: "rect", name: "Blank", width_mm: 1, height_mm: 1 },
    } as unknown as Library;
    expect(withPartName("The drawing of a part (block abc12) is not on the server.", library)).toBe('The drawing of "PLC FC6A" is not on the server.');
    expect(withPartName("The drawing of a part (block zzz) is not on the server.", library)).toContain("(block zzz)");
  });
});
