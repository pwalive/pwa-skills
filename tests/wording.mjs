// Finds sentences that could make an AI act without being asked: deploy, install, submit, delete, publish and so on.
// It knows no grammar, so it finds more than it should. A person decides, and writes the reason into allowed-wording.json.
// It also finds less than it should: no list of words is complete, because an order can always be said in other words. It is a net
// for the ordinary ones. Whoever changes a skill still reads the text with one question: does this act without a yes?
const WORDS = ['deploy(?:s|ed|ing)?', 'publish(?:es|ed|ing)?', 'submit(?:s|ted|ting)?', 'purg(?:e|es|ed|ing)', 'upload(?:s|ed|ing)?', 'overwrit(?:e|es|ing)', 'uninstall(?:s|ed|ing)?', 'install', 'deletes?', 'deleting', 'removes?', 'removing',
  'replace', 'send', 'post', 'release', 'ship', 'launch', 'roll out', 'go(?:es)? (?:live|online)', '(?:put|make|bring|take)s? (?:\\w+ ){0,3}(?:live|online|public)', 'push(?:es)? (?:it|to|(?:the|this|your) (?:change|commit|branch|build|code|release|version|repair|fix)(?:e?s)?)', 'force push', 'merge', 'commit', 'restart', 'reset', 'redirect', 'revoke', 'buy', 'pay', 'sign up', 'accept', 'repairs?', 'fix(?:es)?', 'drop', 'wipe', 'unregister', 'disable', 'switch off', 'turn (?:it )?off',
  'rolls? ?(?:\\w+ ){0,3}(?:back|out)', 'shuts? (?:\\w+ ){0,3}down', 'brings? (?:\\w+ ){0,3}(?:back )?up', 'tweet', 'share (?:it|this|the \\w+) on', 'rotate the', 'erase', 'notify', 'upgrade', 'invalidate', 'flush', '(?:clear|empty) (?:\\w+ ){0,3}(?:cdn|caches?)', '(?:add|update)s? (?:\\w+ ){0,3}(?:packages?|plugins?|dependenc(?:y|ies)|dns)'];
/** Orders with ordinary words, such as "copy" and "run". They count together with what the order is about. */
const some = (number) => `(?:[\\w.'-]+ ){0,${number}}`;
const PLACE = '(?:(?:live|web|old|new|remote) (?:site|server|shop|host)|servers?|host|production|bucket|cloud)';
const ORDERS = [
  `(?:run|start|do|begin|trigger|kick off|execute|apply|tag|increase) ${some(3)}(?:deployment|rollout|release|pipeline|migration)`,
  `(?:copy|move|write|put|transfer|sync|edit|swap|rename|apply|promote|pull|set up|ftp) ${some(6)}(?:to|on|onto|into|with) ${some(2)}${PLACE}`, `(?:run|execute) ${some(6)}on ${some(2)}(?:servers?|host|production)`, 'over (?:ssh|s?ftp)',
  `(?:change|edit|update|set|switch|swap|point|stop|rename) ${some(6)}(?:(?:live|production) (?:site|server|shop|page|app|database|folder)|(?:old|new|web) (?:server|host)|production|dns|nameservers?|database)`,
  `(?:e-?mail|text|message|contact|inform|write to|tell) ${some(2)}(?:customers?|users|subscribers|members|clients|visitors)`,
  `(?:activate|deactivate|enable) ${some(3)}(?:plugins?|extensions?)`, `(?:switch|turn) ${some(3)}(?:plugins?|extensions?) (?:on|off)`, `(?:stop|kill|reload) (?:the |a )?(?:web )?(?:server|process|service|nginx|apache)`, `take ${some(3)}(?:down|offline)`,
  `(?:open|create|register|close|cancel) ${some(3)}(?:accounts?|pull requests?|issue|order|subscription)(?! (?:page|menu|screen|area|settings))`, `register ${some(3)}(?:at|with|in) ${some(2)}(?:store|directory)`, `request (?:a )?review`, `(?:sign|log) (?:everyone|everybody|all \\w+) out`, `empty ${some(3)}(?:table|database)`, 'announce', 'refund', 'charge (?:the|a|his|her|their)', 'truncate',
];
const ACTS = new RegExp(`(?<![\\w-])(?:${[...WORDS, ...ORDERS].join('|')})(?![\\w-])`, 'i');
/** Commands that change a project, a computer or a server, in code blocks and between backticks. */
const COMMANDS = /\b(?:deploy\b|npm (?:install|i|ci|add|uninstall|publish|update)|npx|yarn add|bun (?:add|install)|pnpm (?:add|i|install|dlx)|pip install|composer require|ng (?:add|deploy)|npm (?:version|login)|git (?:push|commit|merge|reset|clean|tag)|gh |rm -|vercel|netlify|wrangler|firebase|docker push|scp |rsync|curl .*(?:-X|--request|--data|-d )|yarn (?:install|release|publish)|(?:npm|pnpm|bun) run (?:release|publish|migrate)|npm --prefix|bunx |(?:apt|apt-get|brew|choco|winget) install|docker[ -]compose up|kubectl |helm |terraform |aws |gcloud |gsutil |heroku |ssh |sftp |lftp |pm2 |systemctl |sudo |wp (?:plugin|theme|core|db|option) |artisan (?:migrate|down|up)|Remove-Item|drop (?:table|database)|delete from|(?:cargo|gradlew|yarn|bun) publish|twine |flyctl |ansible|certbot|nginx -s|service [\w-]+ (?:re)?(?:start|load|stop)|taskkill|pkill|killall|make-keys\.mjs --|make-icons\.mjs \S)/;
/** "The install button" and "after a deploy" are nouns. "Do the deploy" is an order. */
const NOUNS = /(?<!\b(?:do|start|run|trigger|make|begin|kick off|tag) (?:the |an? )?)\b(?:the|an?|own|custom|no|each|every|old|new|first|large|this|last|next|whole|one|broken) (?:install|deploy|release|redirect|post|launch|fix|upload|merge)\b(?! (?:it|them|to|the)\b)|\binstall (?:button|banner|window|offers?|event|message|numbers|dialogs)\b/gi;

/** Every sentence, table cell and command with such a word. */
export function actions(markdown) {
  const found = [];
  let code = false;
  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (/^```/.test(line)) { code = !code; continue; }
    if (code) { if (COMMANDS.test(line)) found.push(line); continue; }
    const spans = [];                                                                 // code and the names of links are no sentences
    const text = line.replace(/`[^`]*`|\[([^\]]*)\]\(https:[^)]*\)/g, (span, link) => { spans.push(link ?? span); return `\u0001${spans.length - 1}\u0002`; }).replace(/^(?:[-*>]|\d+\.|#+)\s+/, '');
    for (const part of text.split(/\s*\|\s*|(?<=[.!?]["*)]{0,3})\s+(?=\S)/)) {
      const whole = part.replace(/\u0001(\d+)\u0002/g, (_, i) => spans[i]).trim();
      if (ACTS.test(part.replace(/\u0001\d+\u0002/g, ' ').replace(NOUNS, ' ').replace(/ +/g, ' ')) || [...part.matchAll(/\u0001(\d+)\u0002/g)].some(([, i]) => COMMANDS.test(spans[i]))) found.push(whole);
    }
  }
  return found;
}
