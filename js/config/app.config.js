// App configuration. In production this becomes app.config.json + a `rules`
// table that admins edit; nothing else in the code hard-codes these values.
App.config = {
  appName: 'תכנון הוראה',
  appSub: '',
  resources: [
    { id: 'lab-a', name: 'Lab A' },
    { id: 'room-1', name: 'Meeting room 1' },
    { id: 'scope', name: 'Microscope station' }
  ],

  // The schedule is one fixed week that repeats: a booking sits on a weekday
  // and a time slot, never on a date.
  workDays: [0, 1, 2, 3, 4],          // Sun–Thu (0 = Sunday)
  dayNames: ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'],

  // Study semesters. Each has its own weekly schedule. Winter holds the odd
  // semesters, spring the even ones. Bookings without a semester count as 1.
  // Elective courses have their own tab ("קורסי בחירה") under both seasons;
  // a course can be marked as given in winter or spring on the Courses page.
  seasons: [
    { id: 'winter', name: 'חורף', semesters: [1, 3, 5] },
    { id: 'spring', name: 'אביב', semesters: [2, 4, 6] }
  ],

  // Bookings and requests saved before each had its own year and semester belong to this one
  // (js/core/term.js). A numbered semester keeps its own season.
  firstTerm: { year: '2026-27', season: 'spring' },

  // Time slots, [start, end] in 24-hour HH:MM. Each slot is one booking.
  // Edit freely: add, remove or change slots (e.g. a longer lunch break).
  slots: [
    ['08:30', '09:20'], ['09:30', '10:20'], ['10:30', '11:20'],
    ['11:30', '12:20'], ['12:30', '13:20'], ['13:30', '14:20'],
    ['14:30', '15:20'], ['15:30', '16:20'], ['16:30', '17:20'],
    ['17:30', '18:20'], ['18:30', '19:20'], ['19:30', '20:20']
  ],

  // Courses: any course number is accepted (e.g. 00340010). Every booking and
  // request names a course, a lecturer and one of these session types.
  courseCodePattern: /\S/,
  // Rows imported without a room go to this room.
  noRoomName: 'ללא חדר',
  sessionTypes: ['הרצאה', 'תרגול', 'מעבדה', 'פרויקט'],
  // How a type is worded in requests (the saved value stays the one above).
  requestTypeNames: { 'פרויקט': 'הנחיית פרויקט' },
  // Times when nothing (or some session types) may be booked. day: 0 = Sunday.
  // A slot is blocked when it starts at or after `from` and before `to`.
  // `types`: the session types it applies to; leave it out for all types.
  blockedTimes: [
    { day: 3, from: '12:30', to: '14:30', label: 'צהרי יום ד׳' },
    { day: 1, from: '14:30', to: '15:30', types: ['הרצאה', 'תרגול'], label: 'ללא הרצאות ותרגולים' },
    // Lectures only: tutorials, labs and project guidance are allowed.
    { day: 4, from: '13:30', to: '14:30', types: ['הרצאה'], label: 'ללא הרצאות' }
  ],

  // Who may add, edit, delete and drag bookings on the schedule.
  dragRoles: ['manager'],

  // Older CSV files with a `date` column instead of `day`: how to read 05/01/2027.
  csvDateOrder: 'dmy',
  // Local sync server endpoint (server/sync_server.py). Ignored when not present.
  syncUrl: 'api/events.csv',
  syncPollMs: 2000,

  // Feature flags: set to false to hide a feature without touching its code.
  features: { login: true, home: true, schedule: true, request: true, requests: true, courses: true, reports: true, settings: true },

  // Parameters read by the availability rules (js/rules/rules.js).
  rules: { weeklyQuota: 3 },

  // DEMO ONLY. Real version: Microsoft login via Azure Static Web Apps,
  // roles from a users table, access codes stored hashed on the server.
  demoAccounts: [
    { id: 'u-mgr', name: 'Avery Cohen', email: 'avery.cohen@example.org', roles: ['manager', 'requester'] },
    { id: 'u-noa', name: 'Noa Levi', email: 'noa.levi@example.org', roles: ['requester'] }
  ],
  accessCodes: [
    { code: 'GUEST-2468', id: 'g-guest', name: 'Visiting researcher', roles: ['requester'] },
    { code: 'MGR-1357', id: 'u-mgr', name: 'Avery Cohen', roles: ['manager', 'requester'] }
  ],
  managerEmail: 'scheduling-manager@example.org'
};
