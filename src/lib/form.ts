/** Čita tekstualno polje iz FormData. Lozinke čitaj sa { trim: false }. */
export function formString(
  form: FormData,
  name: string,
  opts: { trim?: boolean } = {},
): string {
  const value = form.get(name);
  if (typeof value !== "string") return "";
  return opts.trim === false ? value : value.trim();
}
