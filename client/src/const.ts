export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

export const startLogin = (
  _provider?: "manus" | "google" | "microsoft" | "github"
) => {
  window.location.assign("/account?auth=login");
};
export const loginError = (): string | null => null;
export const loginErrorMessage = (): string | null => null;
