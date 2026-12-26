import { describe, expect, it } from "vitest";
import { confirmHref, logoutTarget, sameOrigin } from "../web/lib/logout.js";

describe("sign-out rules", () => {
  it("accepts a POST only from our own origin", () => {
    const ours = ["https://spacesmem.com", "https://spaces-preview.vercel.app"];
    expect(sameOrigin("https://spacesmem.com", ours)).toBe(true);
    expect(sameOrigin("https://spaces-preview.vercel.app", ours)).toBe(true);
    expect(sameOrigin("https://evil.example", ours)).toBe(false);
    expect(sameOrigin("https://spacesmem.com.evil.example", ours)).toBe(false);
    expect(sameOrigin(null, ours)).toBe(false);
    expect(sameOrigin("null", [...ours, "null"])).toBe(false);
    expect(sameOrigin("https://spacesmem.com", [null, undefined])).toBe(false);
  });

  it("keeps next only for the invite pages", () => {
    expect(logoutTarget("/activate")).toBe("/activate");
    expect(logoutTarget("/join")).toBe("/join");
    expect(logoutTarget("/join?code=ABCD-2345")).toBe("/join?code=ABCD-2345");
    for (const bad of [null, undefined, "", "/space", "https://evil.example", "//evil.example", "/join?code=x&y=1"]) expect(logoutTarget(bad)).toBe("/");
  });

  it("returns to the signed-out home page from onboarding", () => {
    expect(logoutTarget(undefined)).toBe("/");
    expect(logoutTarget("/start")).toBe("/");
    expect(logoutTarget("/start?storage=byo")).toBe("/");
  });

  it("sends old GET links to the confirm page with a safe next", () => {
    expect(confirmHref(null)).toBe("/auth/signout");
    expect(confirmHref("https://evil.example")).toBe("/auth/signout");
    expect(confirmHref("/join?code=ABCD-2345")).toBe("/auth/signout?next=%2Fjoin%3Fcode%3DABCD-2345");
  });
});
