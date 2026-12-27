// Site settings for the online version (GitHub Pages) and the admin's local copy.
// Loaded right after the app's own js/config/app.config.js, so it can change it.
// planb/build_site.py adds this file and the other planb/web files to the app.
App.planbConfig = {
  appName: 'מתכנן מערכת שעות',

  // The academic year lecturers fill in on the "תכנון הוראה שנתי" page (plan.js).
  // Change both lines once a year; the plans of earlier years stay in plans.csv.
  planYear: '2027-28',
  planYearName: 'תשפ"ח (2027/28)',

  // How people sign in:
  //   'keys'       lecturers type their key from users.csv (their full name without
  //                spaces); the admin signs in with a username and password kept as
  //                the repository secrets PLANNER_ADMIN_USER / PLANNER_ADMIN_PASSWORD.
  //   'microsoft'  Microsoft (Entra ID) sign-in, below. Kept for later.
  signIn: 'keys',

  // Filled in by the build from the two secrets above: a slow hash (PBKDF2) the
  // site checks the admin password against. Stays empty here.
  adminCheck: '',

  // Microsoft sign-in (Entra ID app registration, platform "Single-page application").
  // See docs/tutorials/online-setup.md. Both are IDs, not secrets.
  microsoft: {
    clientId: '',                 // Application (client) ID, e.g. 00000000-0000-0000-0000-000000000000
    tenant: 'organizations'       // Directory (tenant) ID of the Technion, or 'organizations' / 'common'
  },

  // Where "request access" emails go (the only email the site sends). Empty =
  // the first manager/admin in users.csv (the build copies it into users.json).
  adminEmail: '',

  // Requests and approvals are saved by a GitHub Actions job (.github/workflows/planner.yml).
  // dispatchKey stays empty here: the build adds it to the published site only
  // (a fine-grained token with "Actions: write" on this repo; see the guide).
  github: { repo: '', workflow: 'planner.yml', ref: 'main', dispatchKey: '' },

  // Mixed into the hashed emails in users.json. Changing it needs a rebuild.
  userHashSalt: 'rotems-planner-v1',

  // users.csv `role` column → app roles. Hebrew or English.
  roles: {
    admin: ['manager', 'requester'], manager: ['manager', 'requester'], 'מנהל': ['manager', 'requester'], 'מנהלת': ['manager', 'requester'],
    lecturer: ['requester', 'lecturer'], 'מרצה': ['requester', 'lecturer'],
    ta: ['requester', 'ta'], 'מתרגל': ['requester', 'ta'], 'מתרגלת': ['requester', 'ta'],
    student: ['student'], 'סטודנט': ['student'], 'סטודנטית': ['student']
  }
};

App.config.appName = App.planbConfig.appName;
App.config.appSub = 'הוראה בהנדסת מכונות';
// The app's own sign-in page (demo accounts and codes) is replaced by planb/web/auth.js.
App.config.features.login = false;
App.config.demoAccounts = [];
App.config.accessCodes = [];
