import { describe, expect, it } from "vitest";
import manifest from "../../public/manifest.json";
import { isServiceWorkerAllowed } from "@/lib/pwa-guard";

const prod = { prod: true, inIframe: false, search: "" };

describe("offline support registration", () => {
  it("registers on the published app", () => {
    expect(isServiceWorkerAllowed("pixel-perfect-picture-0073.lovable.app", prod)).toBe(true);
  });

  it("never registers in Lovable previews", () => {
    expect(isServiceWorkerAllowed("id-preview--b10c5258-8a24-47df-9404-7b8f85bbb07d.lovable.app", prod)).toBe(false);
    expect(isServiceWorkerAllowed("preview--pixel-perfect-picture-0073.lovable.app", prod)).toBe(false);
    expect(isServiceWorkerAllowed("b10c5258-8a24-47df-9404-7b8f85bbb07d.lovableproject.com", prod)).toBe(false);
    expect(isServiceWorkerAllowed("project--b10c5258-8a24-47df-9404-7b8f85bbb07d-dev.lovable.app", prod)).toBe(false);
  });

  it("never registers in development, inside the editor frame, or with ?sw=off", () => {
    expect(isServiceWorkerAllowed("pixel-perfect-picture-0073.lovable.app", { ...prod, prod: false })).toBe(false);
    expect(isServiceWorkerAllowed("pixel-perfect-picture-0073.lovable.app", { ...prod, inIframe: true })).toBe(false);
    expect(isServiceWorkerAllowed("pixel-perfect-picture-0073.lovable.app", { ...prod, search: "?sw=off" })).toBe(false);
  });
});

describe("app manifest", () => {
  it("uses the requested app identity", () => {
    expect(manifest.name).toBe("Verify Number Hub");
    expect(manifest.short_name).toBe("VerifyHub");
    expect(manifest.id).toBe("com.verifynumberhub.app");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#0F172A");
  });

  it("has 192 and 512 icons usable as any and maskable", () => {
    const sizes = manifest.icons.filter((i) => i.purpose === "any maskable").map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });
});
