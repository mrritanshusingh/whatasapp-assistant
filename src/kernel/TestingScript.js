const SecurityDAC = require('./SecurityDAC');

const rawRow = {
    id: 'test1',
    time: '2026-04-01 12:00',
    title: 'Secret Meeting',
    notes: 'Very secret',
    row_sec: '@personal_chats',
    title_alias: 'Busy'
};

const requestContext = {
    badges: ['global', 'user123@lid'],
    is_admin: false
};

const result = SecurityDAC.filter(rawRow, requestContext, 'calendar_events');
console.log(result);
