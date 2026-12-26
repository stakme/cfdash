import { useEffect, useState } from "react";
import { Badge, Button, Callout, Card, Flex, Grid, Heading, Text } from "@radix-ui/themes";
import { AlertCircle, LayoutGrid, Plus } from "lucide-react";
import { api, formatRelTime } from "../api.js";

export function DashboardsList({ onNavigate, onNewDashboard }) {
  const [dashboards, setDashboards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api("/api/dashboards")
      .then((data) => {
        if (active) setDashboards(data.dashboards || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="canvas-page">
      <Flex align="end" justify="between" gap="4" wrap="wrap" mb="5">
        <div>
          <Heading size="6" style={{ letterSpacing: "-0.025em" }}>Dashboards</Heading>
          <Text size="2" color="gray">
            On-demand SQL dashboards protected by Cloudflare Access. No scheduled cron jobs.
          </Text>
        </div>
        <Flex gap="2">
          <Button variant="surface" color="gray" onClick={() => onNavigate("/queries/new")} style={{ cursor: "pointer" }}>
            <Plus size={14} /> New Query
          </Button>
          <Button onClick={onNewDashboard} style={{ cursor: "pointer" }}>
            <Plus size={14} /> New Dashboard
          </Button>
        </Flex>
      </Flex>

      {error ? (
        <Callout.Root color="red" variant="surface">
          <Callout.Icon><AlertCircle size={15} /></Callout.Icon>
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      ) : loading ? (
        <Text size="2" color="gray">Loading dashboards...</Text>
      ) : dashboards.length === 0 ? (
        <Card size="3">
          <Flex direction="column" align="center" gap="3" py="6">
            <LayoutGrid size={28} color="var(--gray-8)" strokeWidth={1.5} />
            <Heading size="4">No dashboards yet</Heading>
            <Text size="2" color="gray">
              Combine charts and tables from BigQuery (OIDC) and Cloudflare Logs.
            </Text>
            <Button onClick={onNewDashboard} style={{ cursor: "pointer" }}>
              <Plus size={14} /> Create First Dashboard
            </Button>
          </Flex>
        </Card>
      ) : (
        <Grid columns={{ initial: "1", sm: "2", lg: "3" }} gap="4">
          {dashboards.map((d) => (
            <Card
              key={d.id}
              size="2"
              className="dash-card"
              onClick={() => onNavigate(`/dashboards/${encodeURIComponent(d.slug || d.id)}`)}
            >
              <Flex direction="column" gap="2" style={{ height: "100%" }}>
                <Heading size="3" style={{ letterSpacing: "-0.015em" }}>{d.name}</Heading>
                <Text size="2" color="gray" style={{ flex: 1 }}>
                  {d.description || "—"}
                </Text>
                {d.tags?.length ? (
                  <Flex gap="1" wrap="wrap">
                    {d.tags.map((t) => (
                      <Badge key={t} size="1" color="gray" variant="soft">{t}</Badge>
                    ))}
                  </Flex>
                ) : null}
                <Flex justify="between" align="center" pt="2" style={{ borderTop: "1px solid var(--gray-a4)" }}>
                  <Text size="1" color="gray" className="tabular">{d.widgetCount || 0} widgets</Text>
                  <Text size="1" color="gray">Updated {formatRelTime(d.updatedAt)}</Text>
                </Flex>
              </Flex>
            </Card>
          ))}
        </Grid>
      )}
    </main>
  );
}
