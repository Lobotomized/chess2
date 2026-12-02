// Stripe Checkout for custom fighting-game orders ("Your Crew, Fighting").
//
// The landing page is a static page with no backend, so it can't create a
// Checkout Session itself and must never hold a secret key. Instead its
// "Pay deposit" button is a plain link to GET /custom-game/checkout with the
// order size in the query string. This route recomputes the price here (the
// page's numbers are never trusted), creates a one-off Checkout Session for
// the 50% deposit with the same Stripe account the race purchases use, and
// redirects the buyer to Stripe.
//
// The existing /webhook ignores these payments: their client_reference_id
// starts with "customgame-", which is not a user id.

const RATES = {
    base: 4900,          // cents
    player: 3900,        // 1st to 8th player
    playerAfter8: 2900,  // 9th player onwards
    place: 3900,
    trailer: 7900,
    music: 4900,
    tournament: 14900,
};
const LIMITS = { minPlayers: 2, maxPlayers: 16, minPlaces: 0, maxPlaces: 6 };

function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function flag(value) {
    return value === '1' || value === 'true' || value === 'on';
}

// The order as the server understands it, from untrusted query parameters.
function parseOrder(query) {
    return {
        players: clampInt(query.players, LIMITS.minPlayers, LIMITS.maxPlayers, LIMITS.minPlayers),
        places: clampInt(query.places, LIMITS.minPlaces, LIMITS.maxPlaces, 0),
        trailer: flag(query.trailer),
        music: flag(query.music),
        tournament: flag(query.tournament),
        rush: flag(query.rush),
        // Stripe's client_reference_id allows letters, digits, '-' and '_' only.
        ref: String(query.ref || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
    };
}

// Same formula as the landing page's calculator, in cents.
function priceOrder(order) {
    let total = RATES.base
        + Math.min(order.players, 8) * RATES.player
        + Math.max(order.players - 8, 0) * RATES.playerAfter8
        + order.places * RATES.place;
    if (order.trailer) total += RATES.trailer;
    if (order.music) total += RATES.music;
    if (order.tournament) total += RATES.tournament;
    if (order.rush) total += Math.round(total * 0.5);
    const deposit = Math.round(total / 2);
    return { total, deposit };
}

function describeOrder(order) {
    const extras = [
        order.trailer && 'trailer',
        order.music && 'custom music',
        order.tournament && 'tournament night',
        order.rush && 'rush',
    ].filter(Boolean);
    return `${order.players} players, ${order.places} ${order.places === 1 ? 'place' : 'places'}`
        + (extras.length ? `, ${extras.join(', ')}` : '');
}

function mountCustomGameCheckout(app, stripe) {
    const successUrl = process.env.CUSTOM_GAME_SUCCESS_URL || 'https://chesstwo.org/custom-game/thanks';
    const cancelUrl = process.env.CUSTOM_GAME_CANCEL_URL || 'https://oligo.asenmitrev.uk/';

    app.get('/custom-game/checkout', async (req, res) => {
        const order = parseOrder(req.query);
        const { total, deposit } = priceOrder(order);
        try {
            const session = await stripe.checkout.sessions.create({
                mode: 'payment',
                line_items: [{
                    quantity: 1,
                    price_data: {
                        currency: 'usd',
                        unit_amount: deposit,
                        product_data: {
                            name: 'Custom fighting game: 50% deposit',
                            description: `${describeOrder(order)}. Total $${(total / 100).toFixed(2)}; the rest is due when your preview is ready.`,
                        },
                    },
                }],
                client_reference_id: `customgame-${order.ref || 'noref'}`,
                metadata: {
                    kind: 'custom_game_deposit',
                    ref: order.ref,
                    players: String(order.players),
                    places: String(order.places),
                    extras: describeOrder(order),
                    total_cents: String(total),
                },
                success_url: successUrl,
                cancel_url: cancelUrl,
            });
            res.redirect(303, session.url);
        } catch (err) {
            console.error('Custom game checkout failed:', err.message);
            res.status(502).send('Payment is unavailable right now. Please contact us to place your order.');
        }
    });

    app.get('/custom-game/thanks', (req, res) => {
        res.type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Deposit received</title></head>
<body style="font:17px/1.5 system-ui,sans-serif;max-width:36em;margin:3em auto;padding:0 16px">
<h1>Deposit received, thank you!</h1>
<p>Your custom fighting game is booked. If you haven't yet, send your order summary with the photos of every player and place.
Your playable preview arrives two weeks after we have everything.</p>
</body></html>`);
    });
}

module.exports = { mountCustomGameCheckout, parseOrder, priceOrder, describeOrder, RATES };
