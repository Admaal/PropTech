import { describe, expect, it, vi } from "vitest";
import { handleReconcile } from "./reconcile-route.js";

function deps({ authorized = true, fails = false } = {}) {
  return {
    authorize: vi.fn(async () => authorized),
    reconcile: vi.fn(async () => {
      if (fails) throw new Error("sin base de datos");
    }),
  };
}

describe("POST /internal/reconcile", () => {
  it("sin token válido responde 401 y no toca la base", async () => {
    const d = deps({ authorized: false });
    expect(await handleReconcile("Bearer x", d)).toEqual({ status: 401 });
    expect(d.reconcile).not.toHaveBeenCalled();
  });

  it("con token válido reconcilia y responde 204 al terminar", async () => {
    const d = deps();
    expect(await handleReconcile("Bearer ok", d)).toEqual({ status: 204 });
    expect(d.authorize).toHaveBeenCalledWith("Bearer ok");
    expect(d.reconcile).toHaveBeenCalledOnce();
  });

  it("si la reconciliación falla responde 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await handleReconcile("Bearer ok", deps({ fails: true }))).toEqual({ status: 500 });
  });
});
