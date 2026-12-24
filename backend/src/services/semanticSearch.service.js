import Review from '../models/Review.js';
import { withLocalData } from './game.service.js';
import { genreAffinity } from './recommend.js';
import { getSearchIndex } from './searchIndex.js';
import { createReasons } from './searchReasons.js';

let reasons;

const toCard = (game) => ({
    _id: game.id, // replaced by Hitbox's own id when the game is saved here
    igdbId: game.id,
    title: game.title,
    coverImage: game.cover,
    genre: game.genres,
    releaseYear: game.year,
    rating: 0,
});

// The member's ratings: genre taste, computed exactly as recommendations and the backlog do, and the games to cite.
const loadTaste = async (userId) => {
    if (!userId) return { affinity: new Map(), rated: [] };
    const reviews = await Review.find({ user: userId })
        .select('game rating')
        .populate('game', 'title genre igdbId')
        .lean();
    const known = reviews.filter((r) => r.game);
    const mine = new Map(known.map((r) => [String(r.game._id), r.rating]));
    const genres = new Map(known.map((r) => [String(r.game._id), r.game.genre ?? []]));
    return {
        affinity: genreAffinity(mine, genres),
        rated: known.map((r) => ({ id: r.game.igdbId, title: r.game.title, rating: r.rating })),
    };
};

// Ranked games for a request in plain English, each with its hours to beat and a one-line reason.
export const searchByDescription = async (q, userId) => {
    const taste = await loadTaste(userId);
    const index = getSearchIndex();
    reasons ??= createReasons(index);

    const { request, results, unknownLength } = index.search(q, { affinity: taste.affinity });
    const cards = await withLocalData([...results, ...unknownLength].map(({ game }) => toCard(game)));
    const items = [...results, ...unknownLength].map(({ game }, i) => ({
        game: cards[i],
        hours: game.hours,
        reason: reasons(game, request, taste),
    }));

    return {
        understood: {
            like: request.like && { igdbId: request.like.id, title: request.like.title },
            text: request.text,
            minHours: request.minHours,
            maxHours: request.maxHours,
        },
        personalized: taste.rated.length > 0,
        results: items.slice(0, results.length),
        unknownLength: items.slice(results.length),
    };
};
