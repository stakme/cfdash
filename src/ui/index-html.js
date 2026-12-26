export const INDEX_HTML = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>cfdash</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f48120' stroke-width='2.2'%3E%3Crect x='3' y='3' width='7' height='9' rx='1.5'/%3E%3Crect x='14' y='3' width='7' height='5' rx='1.5'/%3E%3Crect x='14' y='12' width='7' height='9' rx='1.5'/%3E%3Crect x='3' y='16' width='7' height='5' rx='1.5'/%3E%3C/svg%3E" />
  <link rel="stylesheet" href="/assets/styles.css" />
</head>
<body>
  <div id="app" class="app-shell">
    <header class="topbar">
      <div class="topbar-left">
        <a href="/dashboards" class="brand" data-nav>
          <svg class="brand-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="9" rx="1.5"></rect>
            <rect x="14" y="3" width="7" height="5" rx="1.5"></rect>
            <rect x="14" y="12" width="7" height="9" rx="1.5"></rect>
            <rect x="3" y="16" width="7" height="5" rx="1.5"></rect>
          </svg>
          <span>cfdash</span>
        </a>
        <nav class="main-nav" aria-label="Primary">
          <a href="/dashboards" class="nav-link" data-nav data-tab="dashboards">Dashboards</a>
          <a href="/queries" class="nav-link" data-nav data-tab="queries">Queries</a>
        </nav>
      </div>
      <div class="topbar-right">
        <div id="ds-status" class="ds-pills" aria-label="Datasource status"></div>
        <button id="btn-new-query" class="btn btn-primary btn-sm" type="button">+ New Query</button>
        <button id="btn-new-dashboard" class="btn btn-secondary btn-sm" type="button">+ Dashboard</button>
        <button id="btn-import-export" class="btn btn-ghost btn-sm" type="button" title="Import or export JSON">Backup</button>
        <button id="btn-theme" class="btn btn-ghost btn-sm" type="button" title="Toggle light/dark theme" aria-label="Toggle theme">Theme</button>
        <span id="user-email" class="user-badge"></span>
      </div>
    </header>
    <main id="main" class="main-content">
      <div class="loading-state">Loading cfdash...</div>
    </main>
  </div>
  <div id="modal-root"></div>
  <div id="toast-root" class="toast-root" aria-live="polite"></div>
  <script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
