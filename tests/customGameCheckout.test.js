const { parseOrder, priceOrder } = require('../customGameCheckout');

describe('custom game checkout pricing', () => {
    test('4 players and 1 place: $244 total, $122 deposit', () => {
        expect(priceOrder(parseOrder({ players: '4', places: '1' }))).toEqual({ total: 24400, deposit: 12200 });
    });

    test('players from the 9th cost $29', () => {
        // 49 + 8*39 + 8*29 + 2*39 = 671
        expect(priceOrder(parseOrder({ players: '16', places: '2' })).total).toBe(67100);
    });

    test('extras and rush', () => {
        // (49 + 2*39 + 79 + 49 + 149) = 404, rush +50% = 606
        const o = parseOrder({ players: '2', places: '0', trailer: '1', music: 'true', tournament: 'on', rush: '1' });
        expect(priceOrder(o)).toEqual({ total: 60600, deposit: 30300 });
    });

    test('untrusted input is clamped and cleaned', () => {
        const o = parseOrder({ players: '-5', places: '99', ref: 'AB12<script>' });
        expect(o.players).toBe(2);
        expect(o.places).toBe(6);
        expect(o.ref).toBe('AB12script');
        expect(parseOrder({}).players).toBe(2);
    });
});
