import { useState } from "react";
import { Button, Dialog, Flex, Separator, Text, TextArea } from "@radix-ui/themes";
import { Download, Upload } from "lucide-react";
import { api, downloadBlob } from "../api.js";

export function BackupDialog({ open, onOpenChange, onImported, toast }) {
  const [jsonText, setJsonText] = useState("");
  const [importing, setImporting] = useState(false);

  const handleExport = async () => {
    try {
      const res = await fetch("/api/export");
      if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
      downloadBlob("cfdash-export.json", await res.text(), "application/json");
      toast("Export downloaded");
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      const payload = JSON.parse(jsonText);
      const res = await api("/api/import", { method: "POST", body: payload });
      toast(`Imported ${res.importedQueries} queries, ${res.importedDashboards} dashboards, ${res.importedWidgets} widgets`);
      setJsonText("");
      onOpenChange(false);
      onImported?.();
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="540px">
        <Dialog.Title>Import / Export JSON Backup</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          Back up or restore all saved queries, visualizations, and dashboards as portable JSON.
        </Dialog.Description>

        <Flex direction="column" gap="3">
          <Flex align="center" justify="between" gap="3">
            <Text size="2" weight="medium">Export current workspace</Text>
            <Button variant="surface" color="gray" onClick={handleExport} style={{ cursor: "pointer" }}>
              <Download size={14} />
              Download JSON
            </Button>
          </Flex>

          <Separator size="4" />

          <Flex direction="column" gap="2">
            <Text size="2" weight="medium">Import from JSON file or text</Text>
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setJsonText(await file.text());
              }}
              style={{ fontSize: 12 }}
            />
            <TextArea
              rows={8}
              placeholder="Paste exported cfdash JSON here..."
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="mono"
              style={{ fontSize: 12 }}
            />
          </Flex>
        </Flex>

        <Flex gap="2" mt="4" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray" style={{ cursor: "pointer" }}>
              Close
            </Button>
          </Dialog.Close>
          <Button onClick={handleImport} disabled={!jsonText.trim() || importing} style={{ cursor: "pointer" }}>
            <Upload size={14} />
            {importing ? "Importing..." : "Import JSON"}
          </Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}
