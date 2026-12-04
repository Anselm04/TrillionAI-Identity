// The browser and server still enforce their own boundaries. Read the
// submitted form only; never share a draft across verification actions.
export function readAuthenticatorCode(form: FormData): string | null {
  const fields = form.getAll("authenticatorCode");
  return fields.length === 1 && typeof fields[0] === "string" && fields[0] !== ""
    ? fields[0]
    : null;
}
