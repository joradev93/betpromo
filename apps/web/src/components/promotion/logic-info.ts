/**
 * What each of the four logic questions means, for the info tooltip beside its label (owner request,
 * 2026-12-03). Plain words, casino values first (MVP scope), in the words `logic-words.ts` shows;
 * the binding text is docs/logic-taxonomy.md section 1.
 */
export const LOGIC_INFO: Readonly<Record<string, string>> = {
  'logic.attaches_to':
    'What the player must do to get the offer: make a deposit, sign up, play over a period, refer a friend, or nothing (free entry).',
  'logic.earned_when':
    'When the reward is given: on qualifying (for simply doing it), as a random drop while playing, on a spin, box or pick, by leaderboard place, in a prize draw, for completed missions, or on reaching a loyalty level.',
  'logic.effect':
    'What kind of bonus it is: a deposit match (a percentage of the deposit), cashback (a percentage back over a period), or a fixed reward that does not depend on the deposit size.',
  choice_group:
    'The offer has options and the player takes only one of them: the parts marked with the same letter are those options. Their values are never added up.',
  'logic.reward_form':
    'How the reward is paid: cash, bonus money, free spins, free bets, tickets, a prize, points, or several forms.',
};
