import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "./error-handler.js";

describe("errorHandler", () => {
  it("no expone detalles crudos de proveedores y devuelve correlation id", () => {
    const json = vi.fn();
    const res = {
      status: vi.fn(() => ({ json })),
    };
    const error = new Error(
      ["SUPABASE_SERVICE_ROLE_KEY", "=secret-value"].join(""),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    errorHandler(
      error,
      { requestId: "request-123" } as never,
      res as never,
      vi.fn(),
    );

    expect(json).toHaveBeenCalledWith({
      error: {
        code: "INTERNAL_ERROR",
        message: "Error interno del servidor",
        request_id: "request-123",
      },
    });
    expect(JSON.stringify(json.mock.calls)).not.toContain("secret-value");
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("secret-value");
    consoleError.mockRestore();
  });

  it("un error interno se registra con mensaje y request id, y la respuesta no los expone", () => {
    const json = vi.fn();
    const res = { status: vi.fn(() => ({ json })) };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJyb2xlIjoic2VydmljZV9yb2xlIn0", "c2lnbmF0dXJl"].join(".");
    const error = Object.assign(
      new Error(`new row violates row-level security policy (token ${jwt})`),
      { code: "42501" },
    );

    errorHandler(
      error,
      { requestId: "request-456", method: "POST", path: "/properties/p1/documents" } as never,
      res as never,
      vi.fn(),
    );

    expect(consoleError).toHaveBeenCalledOnce();
    const line = JSON.parse(String(consoleError.mock.calls[0]![0])) as Record<string, unknown>;
    expect(line).toMatchObject({
      severity: "ERROR",
      request_id: "request-456",
      method: "POST",
      path: "/properties/p1/documents",
      name: "Error",
      code: "42501",
      message: expect.stringContaining("new row violates row-level security policy"),
    });
    expect(line.stack).toEqual(expect.stringContaining("error-handler.test.ts"));
    expect(JSON.stringify(line)).not.toContain(jwt);
    expect(JSON.stringify(json.mock.calls)).not.toContain("row-level");
    consoleError.mockRestore();
  });
});
