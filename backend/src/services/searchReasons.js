// One line on why a search result was picked. Every word comes from the catalogue or the member's own ratings;
// nothing is generated, so a reason can't claim something the data doesn't say.
import { LIKED } from './recommend.js';
import { dot } from './embedding.js';
import { terms } from './keywordSearch.js';

const COMMON = 0.25; // a tag on more than a quarter of the catalogue ("Adventure") explains nothing
const MIN_USES = 5;
// IGDB keywords run from "roguelite" to "bread". Only ones about how a game plays, looks or feels are worth quoting.
const WORTH_SAYING =
    /^(?!collecting)(?:.*)(?:rogue|deck|card|craft|farm|fishing|cooking|turn-based|real.time|stealth|open.world|sandbox|surviv|horror|metroidvania|puzzle|pixel art|hand-drawn|dungeon|loot|procedural|permadeath|base building|city build|exploration|post-apoc|dystop|punk|vampire|zombie|pirate|ninja|samurai|mytholog|medieval|space|science fiction|fantasy|detective|mystery|time (travel|loop)|choices|story rich|atmospheric|cozy|relax|romance|dating|co-op|physics|parkour|superhero|world war|western|souls|combat|hack and slash|tactic|strategy|platform|rhythm|music|racing|driving|management|business|automation|hacking|mining|monster|visual novel|point-and-click|shooter|fighting|simulator|rpg|role-playing|sport|comedy|humor|drama|thriller|historical|psychological)/i;
const DISTINCTIVE = 2.5; // one shared tag is enough if at most 1 game in 12 has it
const CLOSE = 0.5; // how near a tag must be to the words typed to count as a match

const list = (items) =>
    items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

// "Role-playing (RPG)" -> "RPG", "Hack and slash/Beat 'em up" -> "hack and slash", "Fantasy" -> "fantasy"
export const tagName = (tag) => {
    if (tag === 'Role-playing (RPG)') return 'RPG';
    const name = tag.replace(/\s*\(.*\)/, '').split('/')[0];
    return name === name.toUpperCase() ? name : name.toLowerCase();
};

// Names to print, leaving out near-repeats such as "farming simulator" after "farming".
const tagNames = (tags, most) => {
    const names = [];
    const used = new Set();
    for (const name of tags.map(tagName)) {
        const own = terms(name).map((w) => w.slice(0, 7)); // so "roguelike" also covers "roguelite"
        if (names.length === most) break;
        if (own.some((w) => used.has(w))) continue;
        own.forEach((w) => used.add(w));
        names.push(name);
    }
    return names;
};

export const createReasons = ({ games, tags, rarity, uses, position, embed }) => {
    const telling = (tag) =>
        uses.get(tag) >= MIN_USES && uses.get(tag) <= games.length * COMMON && WORTH_SAYING.test(tag);
    const tagVectors = new Map();
    const vectorOf = (tag) => {
        if (!tagVectors.has(tag)) tagVectors.set(tag, embed(tag));
        return tagVectors.get(tag);
    };
    const tagsAt = (id) => tags[position.get(id)] ?? [];

    // Tags both games have, most distinctive first.
    const shared = (a, b) => {
        const other = new Set(tagsAt(b));
        return tagsAt(a)
            .filter((t) => other.has(t) && telling(t))
            .sort((x, y) => rarity(y) - rarity(x));
    };

    const matching = (id, text) => {
        const typedWords = new Set(terms(text));
        const wanted = embed(text);
        return tagsAt(id)
            .map((tag) => ({ tag, typed: terms(tag).some((t) => typedWords.has(t)), near: dot(vectorOf(tag), wanted) }))
            .filter(({ tag, typed }) => typed || WORTH_SAYING.test(tag))
            .map(({ tag, typed, near }) => ({ tag, near: typed ? near + 1 : near }))
            .filter(({ near }) => near >= CLOSE)
            .sort((a, b) => b.near - a.near)
            .map(({ tag }) => tag);
    };

    // rated: [{ id (IGDB), title, rating }] from the member's reviews.
    const tasteReason = (game, rated, affinity) => {
        const own = rated.find((r) => r.id === game.id);
        if (own) return `You rated it ${own.rating}/5`;

        const closest = rated
            .filter((r) => r.rating >= LIKED && position.has(r.id))
            .map((r) => ({ ...r, common: shared(game.id, r.id) }))
            .filter((r) => r.common.length >= 2 || (r.common.length === 1 && rarity(r.common[0]) > DISTINCTIVE))
            .sort((a, b) => b.common.length - a.common.length || b.rating - a.rating)[0];
        if (closest) {
            const why = list(tagNames(closest.common, 2));
            return `You rated ${closest.title} ${closest.rating}/5: also ${why}`;
        }

        const genre = game.genres
            .filter((g) => (affinity.get(g) ?? 0) > 0)
            .sort((a, b) => affinity.get(b) - affinity.get(a))[0];
        return genre ? `Matches your taste for ${tagName(genre)}` : null;
    };

    return (game, request, { rated = [], affinity = new Map() } = {}) => {
        const asked = request.text ? tagNames(matching(game.id, request.text), 2) : [];
        const alike = request.like
            ? tagNames(
                  shared(game.id, request.like.id).filter((t) => !asked.includes(tagName(t))),
                  3,
              )
            : [];

        const parts = [];
        if (asked.length) parts.push(`Tagged ${list(asked)}`);
        if (alike.length) parts.push(`Shares ${list(alike)} with ${request.like.title}`);
        if (parts.length === 0) parts.push(capitalize(list(tagNames(game.genres, 3))) || 'Close match overall');
        const taste = tasteReason(game, rated, affinity);
        if (taste) parts.push(taste);
        return `${parts.join('. ')}.`;
    };
};
