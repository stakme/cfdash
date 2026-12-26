import {
  Badge,
  Box,
  Button,
  DropdownMenu,
  Flex,
  IconButton,
  Popover,
  Separator,
  Text,
} from "@radix-ui/themes";
import {
  Archive,
  ChevronDown,
  LayoutDashboard,
  Moon,
  Plus,
  Sun,
  User,
} from "lucide-react";

export function Topbar({
  me,
  route,
  theme,
  onNavigate,
  onToggleTheme,
  onNewDashboard,
  onOpenBackup,
}) {
  const ds = me?.datasources || {};
  const enabledCount = [
    ds.bigquery?.enabled,
    ds.cloudflare_sql?.enabled,
    ds.cloudflare_log_explorer?.enabled,
  ].filter(Boolean).length;

  const isDashboards = route.view === "dashboards" || route.view === "dashboard";
  const isQueries = route.view === "queries" || route.view === "query";

  return (
    <header className="cfdash-topbar">
      <Flex align="center" gap="4" style={{ minWidth: 0 }}>
        <a
          href="/dashboards"
          className="cfdash-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("/dashboards");
          }}
        >
          <span className="cfdash-brand-mark" aria-hidden="true">
            <LayoutDashboard size={14} strokeWidth={2.2} />
          </span>
          <span>cfdash</span>
        </a>
        <nav aria-label="Primary" style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <a
            href="/dashboards"
            className={`cfdash-nav-link ${isDashboards ? "active" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/dashboards");
            }}
          >
            Dashboards
          </a>
          <a
            href="/queries"
            className={`cfdash-nav-link ${isQueries ? "active" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/queries");
            }}
          >
            Queries
          </a>
        </nav>
      </Flex>

      <Flex align="center" gap="2" style={{ flexShrink: 0 }}>
        <Popover.Root>
          <Popover.Trigger>
            <Button variant="surface" color="gray" size="1" style={{ cursor: "pointer" }}>
              <span className={`status-dot ${enabledCount > 0 ? "ok" : ""}`} />
              <span>{enabledCount} Sources</span>
            </Button>
          </Popover.Trigger>
          <Popover.Content width="260px" size="2">
            <Flex direction="column" gap="2">
              <Text size="1" weight="bold" color="gray" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Datasource Bindings
              </Text>
              <Flex justify="between" align="center">
                <Text size="2">BigQuery (OIDC)</Text>
                <Badge size="1" color={ds.bigquery?.enabled ? "green" : "gray"} variant="soft">
                  {ds.bigquery?.enabled ? "Bound" : "Off"}
                </Badge>
              </Flex>
              <Flex justify="between" align="center">
                <Text size="2">Cloudflare SQL</Text>
                <Badge size="1" color={ds.cloudflare_sql?.enabled ? "green" : "gray"} variant="soft">
                  {ds.cloudflare_sql?.enabled ? "Bound" : "Off"}
                </Badge>
              </Flex>
              <Flex justify="between" align="center">
                <Text size="2">Log Explorer REST</Text>
                <Badge size="1" color={ds.cloudflare_log_explorer?.enabled ? "green" : "gray"} variant="soft">
                  {ds.cloudflare_log_explorer?.enabled ? "Enabled" : "Optional"}
                </Badge>
              </Flex>
              {ds.bigquery?.defaultProject ? (
                <>
                  <Separator size="4" my="1" />
                  <Text size="1" color="gray" className="mono">
                    Project: {ds.bigquery.defaultProject}
                  </Text>
                </>
              ) : null}
            </Flex>
          </Popover.Content>
        </Popover.Root>

        <Button
          size="1"
          variant="solid"
          onClick={() => onNavigate("/queries/new")}
          style={{ cursor: "pointer" }}
        >
          <Plus size={14} strokeWidth={2} />
          New Query
        </Button>

        <IconButton
          variant="ghost"
          color="gray"
          size="2"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
          style={{ cursor: "pointer" }}
        >
          {theme === "dark" ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
        </IconButton>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="ghost" color="gray" size="1" style={{ cursor: "pointer" }}>
              <User size={14} strokeWidth={1.75} />
              <Box
                display={{ initial: "none", sm: "block" }}
                style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {me?.email || "Account"}
              </Box>
              <ChevronDown size={12} strokeWidth={1.75} />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end" size="2">
            <DropdownMenu.Label>
              {me?.email || "Signed in"}
              {me?.bypass ? " (local preview)" : ""}
            </DropdownMenu.Label>
            <DropdownMenu.Separator />
            <DropdownMenu.Item onSelect={onNewDashboard}>
              <Plus size={14} /> New Dashboard
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={onOpenBackup}>
              <Archive size={14} /> Import / Export JSON
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={onToggleTheme}>
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              {theme === "dark" ? "Light theme" : "Dark theme"}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>
    </header>
  );
}
