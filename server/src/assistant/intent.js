/* Picks one intent from the parser's scores, the entities found and the user's role. Pure: no database. */
import { hasSearchEntities } from './nlu.js';

const PRIORITY = ['why_status', 'cancel', 'my_signups', 'join', 'save_prefs', 'ngo_needs', 'ngo_status', 'post_help', 'admin_pending', 'reset', 'smartfill', 'about', 'help', 'find', 'thanks', 'greet'];

export function chooseIntent(parsed, user) {
  const { intents, entities, text } = parsed;
  const ranked = Object.entries(intents).sort((a, b) => b[1] - a[1] || PRIORITY.indexOf(a[0]) - PRIORITY.indexOf(b[0]));
  let intent = ranked[0]?.[0] || null;
  const searchy = hasSearchEntities(entities);
  if (/^(why|how come|ليه|لماذا)\b/.test(text) && !intents.why_status && !intents.smartfill) intent = 'explain';
  if ((intent === 'greet' || intent === 'thanks' || intent === 'help') && searchy) intent = 'find';
  if (!intent && searchy) intent = 'find';
  if (!intent && entities.ordinal && entities.ordinal !== 'this') intent = 'details';
  /* "How are my activities doing?" means sign-ups to a volunteer and a forecast to an organisation. */
  if (user?.role === 'ngo' && intent === 'my_signups') intent = 'ngo_status';
  if (user?.role === 'volunteer' && intent === 'ngo_status') intent = 'my_signups';
  return intent;
}
