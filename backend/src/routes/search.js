import express from 'express';
import validate from '../middleware/validate.js';
import optionalAuth from '../middleware/optionalAuth.js';
import { searchByDescription } from '../services/semanticSearch.service.js';
import { searchAll } from '../services/search.service.js';
import * as schemas from '../schemas/index.js';

const router = express.Router();

router.get('/', validate({ query: schemas.search.query }), async (req, res) => {
    res.json(await searchAll(req.valid.query.q));
});

// Plain-English search. Signed-in members get their own taste in the ranking and the reasons.
router.get('/describe', optionalAuth, validate({ query: schemas.search.describeQuery }), async (req, res) => {
    res.json(await searchByDescription(req.valid.query.q, req.user?.id));
});

export default router;
