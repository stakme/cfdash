import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Flex,
  Heading,
  IconButton,
  Table,
  Text,
  TextField,
  Tooltip,
} from "@radix-ui/themes";
import { AlertCircle, Plus, Search, Trash2 } from "lucide-react";
import { api, DS_LABELS, formatRelTime } from "../api.js";

export function QueriesList({ onNavigate, toast }) {
  const [queries, setQueries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    api("/api/queries")
      .then((data) => {
        if (active) setQueries(data.queries || []);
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

  const needle = search.trim().toLowerCase();
  const filtered = queries.filter(
    (q) =>
      !needle ||
      q.name.toLowerCase().includes(needle) ||
      (q.description || "").toLowerCase().includes(needle) ||
      (q.sql || "").toLowerCase().includes(needle),
  );

  return (
    <main className="canvas-page">
      <Flex align="end" justify="between" gap="4" wrap="wrap" mb="5">
        <div>
          <Heading size="6" style={{ letterSpacing: "-0.025em" }}>Saved Queries</Heading>
          <Text size="2" color="gray">
            SQL queries against BigQuery (via Workers OIDC) and Cloudflare Logs.
          </Text>
        </div>
        <Flex gap="2" wrap="wrap">
          <TextField.Root
            placeholder="Search queries..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 240 }}
          >
            <TextField.Slot><Search size={14} /></TextField.Slot>
          </TextField.Root>
          <Button onClick={() => onNavigate("/queries/new")} style={{ cursor: "pointer" }}>
            <Plus size={14} /> New Query
          </Button>
        </Flex>
      </Flex>

      {error ? (
        <Callout.Root color="red" variant="surface">
          <Callout.Icon><AlertCircle size={15} /></Callout.Icon>
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      ) : loading ? (
        <Text size="2" color="gray">Loading queries...</Text>
      ) : (
        <Table.Root variant="surface">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell>Name</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Datasource</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell align="right">Viz</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Last Run</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell align="right">Actions</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {filtered.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={5} align="center">
                  <Text size="2" color="gray">No saved queries match.</Text>
                </Table.Cell>
              </Table.Row>
            ) : (
              filtered.map((q) => (
                <Table.Row key={q.id}>
                  <Table.RowHeaderCell>
                    <a
                      href={`/queries/${encodeURIComponent(q.id)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/queries/${encodeURIComponent(q.id)}`);
                      }}
                      style={{ fontWeight: 600, color: "var(--gray-12)", textDecoration: "none" }}
                    >
                      {q.name}
                    </a>
                    {q.description ? (
                      <Text as="div" size="1" color="gray">{q.description}</Text>
                    ) : null}
                  </Table.RowHeaderCell>
                  <Table.Cell>
                    <Badge
                      size="1"
                      color={q.datasource === "bigquery" ? "blue" : "orange"}
                      variant="soft"
                    >
                      {DS_LABELS[q.datasource] || q.datasource}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell align="right" className="tabular">
                    {(q.visualizations || []).length}
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="2" color="gray">{formatRelTime(q.lastRunAt)}</Text>
                  </Table.Cell>
                  <Table.Cell align="right">
                    <Flex justify="end" align="center" gap="2">
                      <Button
                        size="1"
                        variant="surface"
                        color="gray"
                        onClick={() => onNavigate(`/queries/${encodeURIComponent(q.id)}`)}
                        style={{ cursor: "pointer" }}
                      >
                        Open
                      </Button>
                      <Tooltip content="Archive query">
                        <IconButton
                          size="1"
                          variant="ghost"
                          color="red"
                          aria-label={`Archive ${q.name}`}
                          style={{ cursor: "pointer" }}
                          onClick={async () => {
                            if (!window.confirm(`Archive query "${q.name}"?`)) return;
                            try {
                              await api(`/api/queries/${encodeURIComponent(q.id)}`, { method: "DELETE" });
                              setQueries((prev) => prev.filter((item) => item.id !== q.id));
                              toast("Query archived");
                            } catch (err) {
                              toast(err.message, "err");
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </Tooltip>
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table.Root>
      )}
    </main>
  );
}
