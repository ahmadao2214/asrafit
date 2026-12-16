import { renderHook } from "@testing-library/react-native";

const mockAuth = {
  isLoading: false,
  isAuthenticated: false,
  user: null as null | { intakeCompletedAt?: number },
};
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => mockAuth }));

let mockSegments: string[] = ["(first-run)"];
jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));

// eslint-disable-next-line import/first
import { useFirstRunEntryGuard } from "../../hooks/useFirstRunEntryGuard";

const signedOut = () => {
  mockAuth.isLoading = false;
  mockAuth.isAuthenticated = false;
  mockAuth.user = null;
};
const withProgram = () => {
  mockAuth.isLoading = false;
  mockAuth.isAuthenticated = true;
  mockAuth.user = { intakeCompletedAt: 1 };
};

beforeEach(() => {
  signedOut();
  mockSegments = ["(first-run)"];
});

describe("useFirstRunEntryGuard", () => {
  it("keeps a signed-out athlete in the First Run", () => {
    const { result } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
  });

  it("sends an athlete who arrives signed in with a program to the tabs", () => {
    withProgram();
    const { result } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(true);
  });

  it("keeps an account without a program in the First Run, so it can resume and save", () => {
    mockAuth.isAuthenticated = true;
    mockAuth.user = { intakeCompletedAt: undefined };
    const { result } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
  });

  it("waits for auth, then decides", () => {
    mockAuth.isLoading = true;
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
    withProgram();
    rerender({});
    expect(result.current).toBe(true);
  });

  it("does not bounce a save that finishes on the reveal", () => {
    mockSegments = ["(first-run)", "reveal"];
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
    // The account gets its program while the reveal is still up
    withProgram();
    rerender({});
    expect(result.current).toBe(false);
  });

  it("decides again when history brings a First Run screen back", () => {
    mockSegments = ["(first-run)", "about"];
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
    // Signed in, then Today (both `/` on web), then browser Back
    withProgram();
    mockSegments = ["(athlete)"];
    rerender({});
    expect(result.current).toBe(false);
    mockSegments = ["(first-run)", "about"];
    rerender({});
    expect(result.current).toBe(true);
  });

  it("treats a different First Run screen as a new entry", () => {
    mockSegments = ["(first-run)"];
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard());
    expect(result.current).toBe(false);
    withProgram();
    mockSegments = ["(first-run)", "sport"];
    rerender({});
    expect(result.current).toBe(true);
  });
});
