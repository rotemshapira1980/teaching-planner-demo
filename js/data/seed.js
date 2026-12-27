// Starting data for a browser that has none yet: empty. Courses come from
// importing a bookings or courses file, and bookings from importing a timetable
// (or from data/events.csv when the sync server runs).
// The first prototype filled in 7 made-up courses (003101-003302) with sample
// bookings and requests; App.store removes them from saved data (SAMPLE_CODES).
App.seed = () => ({ courses: [], events: [], requests: [], outbox: [], ruleState: {} });
App.seed.SAMPLE_CODES = ['003101', '003102', '003103', '003201', '003202', '003301', '003302'];
