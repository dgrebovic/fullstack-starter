/** Poruke za Better Auth greške. Nepoznat kod → opšta poruka (ne prikazujemo interne detalje). */
const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Pogrešan email ili lozinka.",
  EMAIL_NOT_VERIFIED: "Email još nije potvrđen. Poslali smo ti novi link.",
  USER_ALREADY_EXISTS: "Nalog sa ovim emailom već postoji.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Nalog sa ovim emailom već postoji.",
  PASSWORD_TOO_SHORT: "Lozinka mora imati bar 8 karaktera.",
  PASSWORD_TOO_LONG: "Lozinka je predugačka.",
  INVALID_TOKEN: "Link je istekao ili je već iskorišćen. Zatraži novi.",
  INVALID_EMAIL: "Email adresa nije ispravna.",
  // [module:organizations] start
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION:
    "Nemaš pravo da pozivaš članove.",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER:
    "Nemaš pravo da ukloniš ovog člana.",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER:
    "Organizacija mora imati bar jednog vlasnika.",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "Ova osoba je već član.",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "Ova osoba je već pozvana.",
  ORGANIZATION_ALREADY_EXISTS: "Organizacija sa tim imenom već postoji.",
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS:
    "Dostigao si najveći broj organizacija.",
  // [module:organizations] end
};

export function authErrorMessage(
  error: { code?: string; status?: number; message?: string } | null,
) {
  if (!error) return null;
  if (error.status === 429)
    return "Previše pokušaja. Sačekaj minut pa pokušaj ponovo.";
  return (
    (error.code && messages[error.code]) ?? "Nešto nije uspelo. Pokušaj ponovo."
  );
}
