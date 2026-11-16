/**
 * Buttons the extension never clicks: anything that signs in, registers, pays, deposits or bets.
 * Reconnaissance only reads (seen at G4: adjarabet cards carry a "JOIN NOW" button).
 */
const RISKY = [
  /\b(join|register|sign ?(in|up)|log ?in|deposit|bet( now)?|play( now)?|claim|opt ?in|subscribe|buy)\b/i,
  /(գրանց|մուտք|դեպոզիտ|խաղա|ստանալ)/i,
  /(регистр|войти|вход|депозит|играть|ставк|получить)/i,
  /(s'inscrire|inscri|connexion|connecter|d[ée]p[oô]t|parier|jouer)/i,
];

export function isRiskyAction(text: string): boolean {
  const t = text.normalize('NFC').trim();
  return t !== '' && RISKY.some((re) => re.test(t));
}
