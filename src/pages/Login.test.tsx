import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Login from "./Login";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuthStatus } from "@/hooks/use-auth";
import { registerPasskey, signInWithPasskey } from "@/lib/passkeys";

vi.mock("@/hooks/use-auth", () => ({
  authKeys: { status: ["auth", "status"] },
  useAuthStatus: vi.fn(),
}));

vi.mock("@/lib/passkeys", () => ({
  browserSupportsWebAuthn: () => true,
  registerPasskey: vi.fn(),
  signInWithPasskey: vi.fn(),
}));

const mockedAuthStatus = vi.mocked(useAuthStatus);
const mockedRegister = vi.mocked(registerPasskey);
const mockedSignIn = vi.mocked(signInWithPasskey);

function mockStatus(
  overrides: Partial<{
    required: boolean;
    authenticated: boolean;
    passkey_configured: boolean;
    enrollment_required: boolean;
  }> = {}
) {
  mockedAuthStatus.mockReturnValue({
    data: {
      data: {
        required: true,
        authenticated: false,
        passkey_configured: false,
        enrollment_required: true,
        ...overrides,
      },
    },
    isLoading: false,
    isError: false,
  } as ReturnType<typeof useAuthStatus>);
}

function renderLogin() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>Home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function renderProtected(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<div>Login screen</div>} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers a passkey with the enrolment token and returns home", async () => {
    mockStatus();
    mockedRegister.mockResolvedValueOnce(undefined);

    renderLogin();
    fireEvent.change(screen.getByLabelText("Enrolment token"), {
      target: { value: "token-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set up passkey" }));

    await waitFor(() => expect(mockedRegister).toHaveBeenCalledWith("token-123"));
    await screen.findByText("Home");
  });

  it("signs in with a configured passkey", async () => {
    mockStatus({ passkey_configured: true, enrollment_required: false });
    mockedSignIn.mockResolvedValueOnce(undefined);

    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with passkey" }));

    await waitFor(() => expect(mockedSignIn).toHaveBeenCalledTimes(1));
    await screen.findByText("Home");
  });

  it("shows a failed registration message", async () => {
    mockStatus();
    mockedRegister.mockRejectedValueOnce(new Error("Invalid enrolment token"));

    renderLogin();
    fireEvent.change(screen.getByLabelText("Enrolment token"), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set up passkey" }));

    await screen.findByText("Invalid enrolment token");
  });
});

describe("RequireAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects an unauthenticated request to login", () => {
    mockStatus({ authenticated: false });
    renderProtected("/");
    expect(screen.getByText("Login screen")).toBeInTheDocument();
  });

  it("renders the app for an authenticated session", () => {
    mockStatus({ authenticated: true });
    renderProtected("/");
    expect(screen.getByText("Home")).toBeInTheDocument();
  });

  it("renders the app when authentication is disabled", () => {
    mockStatus({ required: false, authenticated: false });
    renderProtected("/");
    expect(screen.getByText("Home")).toBeInTheDocument();
  });
});
