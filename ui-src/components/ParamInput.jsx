import { Select, TextField } from "@radix-ui/themes";

export function ParamInput({ def, value, onChange, width = 160 }) {
  const val = value !== undefined && value !== null ? String(value) : def.defaultValue || "";
  if (def.type === "enum") {
    const opts = def.options || [];
    const selected = opts.includes(val) ? val : opts[0] || "";
    return (
      <Select.Root size="1" value={selected} onValueChange={onChange}>
        <Select.Trigger style={{ width, cursor: "pointer" }} />
        <Select.Content position="popper">
          {opts.map((opt) => (
            <Select.Item key={opt} value={opt}>
              {opt}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    );
  }
  if (def.type === "number") {
    return (
      <TextField.Root
        size="1"
        type="number"
        step="any"
        value={val}
        onChange={(e) => onChange(e.target.value)}
        style={{ width }}
      />
    );
  }
  if (def.type === "date") {
    return (
      <TextField.Root
        size="1"
        type="date"
        value={val}
        onChange={(e) => onChange(e.target.value)}
        style={{ width }}
      />
    );
  }
  return (
    <TextField.Root
      size="1"
      type="text"
      placeholder={def.type === "datetime" ? "2026-12-01T00:00:00Z" : def.label || def.name}
      value={val}
      onChange={(e) => onChange(e.target.value)}
      style={{ width }}
    />
  );
}
