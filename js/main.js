// Boot: everything is registered by now; draw the first page.
App.shell.start();
App.router.render();
App.sync.start();   // connects to data/events.csv when served by server/sync_server.py
