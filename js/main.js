// Boot: everything is registered by now; draw the first page.
{
  document.getElementById('brand').textContent = App.config.appName;
  App.router.render();
  App.sync.start();   // connects to data/events.csv when served by server/sync_server.py
}
