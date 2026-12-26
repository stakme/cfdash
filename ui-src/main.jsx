import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Callout, Dialog, Flex, Text, TextField, Theme } from "@radix-ui/themes";
import { AlertCircle } from "lucide-react";
import { api } from "./api.js";
import { BackupDialog } from "./components/BackupDialog.jsx";
import { DashboardsList } from "./components/DashboardsList.jsx";
import { DashboardView } from "./components/DashboardView.jsx";
import { QueriesList } from "./components/QueriesList.jsx";
import { QueryWorkbench } from "./components/QueryWorkbench.jsx";
import { Topbar } from "./components/Topbar.jsx";
import "./styles.css";

function parseLocation() {
  const pathname = window.location.pathname;
  const searchParams = new URLSearchParams(window.location.search);
  let route = { view: "dashboards" };
  if (pathname === "/" || pathname === "/dashboards") route = { view: "dashboards" };
  else if (pathname === "/queries") route = { view: "queries" };
  else if (pathname === "/queries/new") route = { view: "query", id: null };
  else {
    const dMatch = /^\/dashboards\/([^/]+)$/.exec(pathname);
    const qMatch = /^\/queries\/([^/]+)$/.exec(pathname);
    if (dMatch) route = { view: "dashboard", id: decodeURIComponent(dMatch[1]) };
    else if (qMatch) route = { view: "query", id: decodeURIComponent(qMatch[1]) };
  }
  return { route, searchParams };
}

function getInitialTheme() {
  const param = new URLSearchParams(window.location.search).get("theme");
  if (param === "light" || param === "dark") return param;
  const saved = localStorage.getItem("cfdash_theme");
  if (saved === "light" || saved === "dark") return saved;
  return "light";
}

function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [me, setMe] = useState(null);
  const [authError, setAuthError] = useState(null);
  const [loc, setLoc] = useState(parseLocation);
  const [toasts, setToasts] = useState([]);
  const [newDashOpen, setNewDashOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);

  const [dashName, setDashName] = useState("");
  const [dashDesc, setDashDesc] = useState("");
  const [dashTags, setDashTags] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const toast = useCallback((message, kind = "ok") => {
    const id = Math.random().toString(16).slice(2);
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const navigate = useCallback((to) => {
    if (window.location.pathname + window.location.search !== to) {
      window.history.pushState({}, "", to);
    }
    setLoc(parseLocation());
  }, []);

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    localStorage.setItem("cfdash_theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    api("/api/me")
      .then((data) => setMe(data))
      .catch((err) => setAuthError(err.message));
  }, []);

  const handleCreateDashboard = async () => {
    const name = dashName.trim();
    if (!name) return toast("Dashboard name is required", "err");
    try {
      const tags = dashTags.split(",").map((t) => t.trim()).filter(Boolean);
      const res = await api("/api/dashboards", {
        method: "POST",
        body: { name, description: dashDesc.trim(), tags },
      });
      setNewDashOpen(false);
      setDashName("");
      setDashDesc("");
      setDashTags("");
      toast("Dashboard created");
      navigate(`/dashboards/${encodeURIComponent(res.dashboard.slug || res.dashboard.id)}`);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  return (
    <Theme
      accentColor="orange"
      grayColor="slate"
      radius="medium"
      scaling="95%"
      appearance={theme}
      hasBackground
    >
      <div className="cfdash-root">
        <Topbar
          me={me}
          route={loc.route}
          theme={theme}
          onNavigate={navigate}
          onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          onNewDashboard={() => setNewDashOpen(true)}
          onOpenBackup={() => setBackupOpen(true)}
        />

        {authError ? (
          <main className="canvas-page">
            <Callout.Root color="red" variant="surface">
              <Callout.Icon><AlertCircle size={16} /></Callout.Icon>
              <Callout.Text>Authentication required: {authError}</Callout.Text>
            </Callout.Root>
          </main>
        ) : !me ? (
          <Flex align="center" justify="center" style={{ minHeight: "calc(100vh - 48px)" }}>
            <Text size="2" color="gray">Loading cfdash...</Text>
          </Flex>
        ) : loc.route.view === "dashboards" ? (
          <DashboardsList key={refreshTick} onNavigate={navigate} onNewDashboard={() => setNewDashOpen(true)} />
        ) : loc.route.view === "dashboard" ? (
          <DashboardView
            key={`${loc.route.id}-${refreshTick}`}
            idOrSlug={loc.route.id}
            onNavigate={navigate}
            toast={toast}
          />
        ) : loc.route.view === "queries" ? (
          <QueriesList key={refreshTick} onNavigate={navigate} toast={toast} />
        ) : (
          <QueryWorkbench
            key={`${loc.route.id || "new"}-${loc.searchParams.toString()}`}
            id={loc.route.id}
            me={me}
            theme={theme}
            searchParams={loc.searchParams}
            onNavigate={navigate}
            onNewDashboard={() => setNewDashOpen(true)}
            toast={toast}
          />
        )}

        {/* Create Dashboard Dialog */}
        <Dialog.Root open={newDashOpen} onOpenChange={setNewDashOpen}>
          <Dialog.Content maxWidth="460px">
            <Dialog.Title>Create Dashboard</Dialog.Title>
            <Flex direction="column" gap="3" mt="3">
              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Name</Text>
                <TextField.Root
                  placeholder="e.g. Production Traffic & Costs"
                  value={dashName}
                  onChange={(e) => setDashName(e.target.value)}
                />
              </Flex>
              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Description</Text>
                <TextField.Root
                  placeholder="Optional description"
                  value={dashDesc}
                  onChange={(e) => setDashDesc(e.target.value)}
                />
              </Flex>
              <Flex direction="column" gap="1">
                <Text size="2" weight="medium">Tags</Text>
                <TextField.Root
                  placeholder="ops, traffic (comma-separated)"
                  value={dashTags}
                  onChange={(e) => setDashTags(e.target.value)}
                />
              </Flex>
            </Flex>
            <Flex justify="end" gap="2" mt="4">
              <Dialog.Close>
                <Button variant="soft" color="gray" style={{ cursor: "pointer" }}>Cancel</Button>
              </Dialog.Close>
              <Button onClick={handleCreateDashboard} style={{ cursor: "pointer" }}>Create</Button>
            </Flex>
          </Dialog.Content>
        </Dialog.Root>

        <BackupDialog
          open={backupOpen}
          onOpenChange={setBackupOpen}
          onImported={() => setRefreshTick((n) => n + 1)}
          toast={toast}
        />

        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              {t.message}
            </div>
          ))}
        </div>
      </div>
    </Theme>
  );
}

createRoot(document.getElementById("root")).render(<App />);
