import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, act } from "@testing-library/react";

// After the login every person goes to the home page ("/"), which decides where each one starts: the administrator of an installation whose
// company was never set up starts at the setup assistant (ESP-015); before, the login went straight to /tickets and skipped it.
const push = vi.fn();
vi.mock("react-router-dom", () => ({ useHistory: () => ({ push }) }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../services/session", () => ({ refreshSession: vi.fn(() => Promise.resolve(null)) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../utils/drafts", () => ({ clearDeviceData: vi.fn() }));
vi.mock("../services/api", () => ({ default: { defaults: { headers: {} }, post: vi.fn(() => Promise.resolve({ data: { token: "t", user: { id: 1, profile: "admin" } } })), delete: vi.fn(), get: vi.fn() } }));
const memoryStorage = () => { let data = {}; return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; }, clear: () => { data = {}; } }; };
vi.stubGlobal("localStorage", memoryStorage());

import useAuth from "../hooks/useAuth.js";

describe("depois do login", () => {
  it("vai para a página inicial, que leva o administrador de instalação nova ao assistente", async () => {
    let auth;
    const Probe = () => { auth = useAuth(); return null; };
    render(<Probe />);
    await act(async () => { await auth.handleLogin({ email: "dona@exemplo.com", password: "x" }); });
    expect(push).toHaveBeenCalledWith("/");
    expect(push).not.toHaveBeenCalledWith("/tickets");
  });
});
