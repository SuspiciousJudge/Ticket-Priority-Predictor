/**
 * Local keyword-based sentiment scorer.
 * No external API — deterministic, instant, zero cost.
 * Returns: 'frustrated' | 'neutral' | 'hopeful' | 'satisfied'
 */

const FRUSTRATED = new Set([
  'angry','furious','unacceptable','broken','terrible','awful','horrible','useless',
  'waste','disgusting','outrageous','ridiculous','incompetent','pathetic','failing',
  'not working','doesnt work','still broken','still not','urgent','emergency',
  'critical','immediately','asap','weeks','days','again','always','never','worst',
  'disappointed','frustrated','annoyed','fed up','sick of','give up','refund',
  'cancel','escalate','legal','lawsuit','management',
]);

const HOPEFUL = new Set([
  'hopefully','please','would like','could you','can you','appreciate','thank you for',
  'waiting','understand','patience','looking forward','hoping','let me know',
  'update me','any progress','status update','when will',
]);

const SATISFIED = new Set([
  'thank','thanks','resolved','fixed','working','great','perfect','excellent',
  'appreciate','wonderful','amazing','happy','satisfied','solved','closed',
  'issue resolved','problem fixed','all good','works now','works fine','much better',
  'appreciate your help','helped me','you rock','well done','good job',
]);

export function scoreText(text = '') {
  const lower = text.toLowerCase();
  let frustrated = 0, hopeful = 0, satisfied = 0;

  for (const w of FRUSTRATED) if (lower.includes(w)) frustrated += 1;
  for (const w of HOPEFUL)    if (lower.includes(w)) hopeful    += 1;
  for (const w of SATISFIED)  if (lower.includes(w)) satisfied  += 1;

  if (satisfied > 0 && satisfied >= frustrated) return 'satisfied';
  if (frustrated > 1 || (frustrated > 0 && hopeful === 0 && satisfied === 0)) return 'frustrated';
  if (hopeful > 0) return 'hopeful';
  if (satisfied > 0) return 'satisfied';
  return 'neutral';
}

export const SENTIMENT_META = {
  frustrated: { emoji: '😤', label: 'Frustrated', color: 'text-red-500',    bg: 'bg-red-50 dark:bg-red-900/20',    border: 'border-red-200 dark:border-red-800',    ring: 'ring-red-400'    },
  neutral:    { emoji: '😐', label: 'Neutral',    color: 'text-gray-500',   bg: 'bg-gray-50 dark:bg-gray-800',     border: 'border-gray-200 dark:border-gray-700',  ring: 'ring-gray-400'   },
  hopeful:    { emoji: '🙂', label: 'Hopeful',    color: 'text-blue-500',   bg: 'bg-blue-50 dark:bg-blue-900/20',  border: 'border-blue-200 dark:border-blue-800',  ring: 'ring-blue-400'   },
  satisfied:  { emoji: '😊', label: 'Satisfied',  color: 'text-green-500',  bg: 'bg-green-50 dark:bg-green-900/20',border: 'border-green-200 dark:border-green-800',ring: 'ring-green-400'  },
};

const RANK = { frustrated: 0, neutral: 1, hopeful: 2, satisfied: 3 };

/** Returns true if sentiment dropped 2+ levels in the last 3 entries */
export function shouldEscalate(arc = []) {
  if (arc.length < 2) return false;
  const last3 = arc.slice(-3);
  const drop = RANK[last3[0].sentiment] - RANK[last3[last3.length - 1].sentiment];
  return drop >= 2;
}
