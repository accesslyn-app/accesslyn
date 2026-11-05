export function emailIsValid(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
export function passwordError(password: string) {
  return password.length < 8
    ? "Use at least 8 characters for your password."
    : null;
}
export function homeForRole(role: string | undefined) {
  return role === "admin"
    ? ("/(admin)/dashboard" as const)
    : ("/(user)/home" as const);
}
export function canOpenAdmin(role: string | undefined) {
  return role === "admin";
}
